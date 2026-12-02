// RevenueCat -> Supabase subscription webhook.
//
// Deploy:
//   supabase functions deploy revenuecat-webhook --no-verify-jwt
//   supabase secrets set REVENUECAT_WEBHOOK_SECRET=<long-random-string>
// Then paste the URL and the same secret into RevenueCat -> Integrations ->
// Webhooks. See docs/billing.md.
//
// RevenueCat cannot present a Supabase JWT, so `verify_jwt = false` in
// config.toml and the Authorization header carries our shared secret. The
// service-role key stays server-side and is provided by Supabase.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RevenueCatEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  product_id?: string | null;
  store?: string | null;
  period_type?: string | null;
  expiration_at_ms?: number | null;
  original_transaction_id?: string | null;
  entitlement_ids?: string[] | null;
};

type SubscriptionStatus =
  | "active"
  | "trialing"
  | "in_grace"
  | "expired"
  | "refunded"
  | "inactive";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function secureEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function resolveStatus(event: RevenueCatEvent): SubscriptionStatus | null {
  const type = (event.type ?? "").toUpperCase();
  const period = (event.period_type ?? "").toUpperCase();
  const expiration = event.expiration_at_ms
    ? new Date(event.expiration_at_ms).getTime()
    : null;
  const stillInPeriod = expiration === null || expiration > Date.now();
  const activeStatus: SubscriptionStatus =
    period === "TRIAL" || period === "INTRO" ? "trialing" : "active";

  switch (type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "PRODUCT_CHANGE":
    case "UNCANCELLATION":
    case "REFUND_REVERSED":
    case "SUBSCRIPTION_EXTENDED":
    case "TEMPORARY_ENTITLEMENT_GRANT":
      return activeStatus;

    // Auto-renew turned off: access continues until the paid period ends.
    case "CANCELLATION":
      return stillInPeriod ? activeStatus : "expired";

    case "BILLING_ISSUE":
      return "in_grace";

    case "EXPIRATION":
    case "SUBSCRIPTION_PAUSED":
      return "expired";

    case "REFUND":
      return "refunded";

    // TRANSFER moves an anonymous purchase to a now-identified customer. The
    // app's own sync covers the new user id on next launch.
    case "TRANSFER":
    case "SUBSCRIBER_ALIAS":
      return null;

    default:
      return null;
  }
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const secret = Deno.env.get("REVENUECAT_WEBHOOK_SECRET") ?? "";
  const authorization = request.headers.get("authorization") ?? "";

  if (!secret || !secureEquals(authorization, `Bearer ${secret}`)) {
    return json({ error: "unauthorized" }, 401);
  }

  let event: RevenueCatEvent;
  try {
    const payload = await request.json();
    event = payload?.event ?? payload;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (!event || typeof event !== "object" || !event.type) {
    return json({ error: "invalid_event" }, 400);
  }

  const userId = event.app_user_id ?? "";
  // Anonymous ids and unknown shapes are acknowledged so RevenueCat does not
  // retry forever; the app re-syncs once the user is signed in.
  if (!UUID.test(userId)) {
    return json({ ok: true, ignored: "app_user_id is not a Supabase user id" });
  }

  const status = resolveStatus(event);
  if (!status) {
    return json({ ok: true, ignored: `unhandled event: ${event.type}` });
  }

  // If the project ever grows a second entitlement, only write the one the app
  // reads. RevenueCat omits the list on some event types.
  if (
    Array.isArray(event.entitlement_ids) &&
    event.entitlement_ids.length > 0 &&
    !event.entitlement_ids.includes("pro")
  ) {
    return json({ ok: true, ignored: "event is for another entitlement" });
  }

  const store =
    (event.store ?? "").toUpperCase() === "PLAY_STORE"
      ? "play_store"
      : (event.store ?? "").toUpperCase() === "STRIPE"
        ? "stripe"
        : (event.store ?? "").toUpperCase() === "PROMOTIONAL"
          ? "promo"
          : "app_store";

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "server_misconfigured" }, 500);
  }

  const row = {
    user_id: userId,
    entitlement: "pro",
    plan: "family",
    status,
    store,
    product_id: event.product_id ?? null,
    expires_at: event.expiration_at_ms
      ? new Date(event.expiration_at_ms).toISOString()
      : null,
    original_transaction_id: event.original_transaction_id ?? null,
    source: "revenuecat_webhook",
    updated_at: new Date().toISOString(),
  };

  const response = await fetch(
    `${supabaseUrl}/rest/v1/family_subscriptions?on_conflict=user_id`,
    {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(row),
    },
  );

  if (!response.ok) {
    const detail = await response.text();
    console.error("family_subscriptions upsert failed", response.status, detail);
    // 500 makes RevenueCat retry later.
    return json({ error: "write_failed" }, 500);
  }

  return json({ ok: true, status });
});
