# Billing — DoPlan Pro

DoPlan is free to join and free to coordinate. **DoPlan Pro** is an optional
subscription for families who want more help. One purchase covers
every guardian a child is shared with, so the invited co-parent never hits a
paywall.

| | Free | Pro |
|---|---|---|
| Family and child calendars | ✓ | ✓ |
| Custody schedule and overrides | ✓ | ✓ |
| Activities, contacts | ✓ | ✓ |
| Direct chats, push notifications | ✓ | ✓ |
| Add, split and settle expenses by hand, payment history | ✓ | ✓ |
| Show the phone's calendars, subscribe to DoPlan's | ✓ | ✓ |
| Adults per child, you included | 2 | 4 |
| Group chats you have started | 1 | Unlimited |
| Pay with Swish from the app | | ✓ |
| Attach receipts, recurring costs | | ✓ |
| Import calendar files (`.ics`) | | ✓ |

Gating is deliberately soft: viewing never loses data, and only write actions
open the paywall. Groups and adults that are there already stay. The code lives in:

- `hooks/useEnsurePro.tsx` — asks for Pro where something needs it.
- `lib/guardianLimit.ts` and `moreGroupsNeedPro` (`lib/chat/mainChat.ts`) — the
  limits of the plans (unit tested). `supabase/guardian_limit.sql` holds the first.
- `lib/billing.ts` — pure entitlement / plan / error helpers (unit tested).
- `lib/purchases.ts` — RevenueCat SDK wrapper, safe when no key is configured.
- `lib/subscription.tsx` — `SubscriptionProvider` / `useSubscription()`; merges
  the RevenueCat entitlement with the family-wide Supabase status.
- `components/billing/Paywall.tsx` — the paywall (packages, trial, restore, legal
  links). `lib/proReasons.ts` puts what somebody just tried to do first. From a
  sheet it opens on top (`lib/overSheet.ts`), so what was filled in is kept.
- `components/billing/ProUpsellCard.tsx` — the in-screen upsell.
- `supabase/family_subscriptions.sql` — entitlement table + family resolution.
- `supabase/functions/revenuecat-webhook/index.ts` — store lifecycle webhook.

## How the family entitlement works

RevenueCat answers "did **this** account pay?". Supabase answers "does **this
family** have Pro?".

```
family_pro_status()
├─ own row in family_subscriptions is live           -> Pro (source = self)
└─ any guardian sharing a child has a live row       -> Pro (source = family)
```

`family_subscriptions` is keyed by the payer's Supabase user id. Guardians may
read their own row and the rows of people they co-parent with; nobody can write
another user's row. `sync_family_subscription()` lets the payer's app mirror its
own RevenueCat entitlement until the webhook is live, and `source =
'revenuecat_webhook'` / `'comp'` rows are never overwritten by it.

A child has two guardians at most, and four when one of them has Pro
(`supabase/guardian_limit.sql`), so a purchase reaches the payer and up to three
others for each child.

Scaling note: this is a per-family entitlement, not per seat. A second paying
guardian cannot "double charge" the family because either live row is enough.

Security note: writes are soft in v1. `sync_family_subscription()` trusts the
payer's own client, and Pro features are gated in the UI rather than in RLS, so a
determined free user could call the RPC or write the rows directly. That is
a revenue leak inside their own family, not a data-access hole (RLS still
protects every child, receipt and message). Once the webhook is live and verified
in production, harden it by revoking the interim RPC and adding
`is family pro` checks to the policies and functions behind the Pro features:

```sql
revoke execute on function
  public.sync_family_subscription(boolean, timestamptz, text, text, boolean)
  from authenticated;
```

## One-time setup

### 1. RevenueCat project (iOS done)

The DoPlan project exists and is what the app uses. **Reuse these; don't create
new products**: a product id can't be used again in App Store Connect, even
after the product is deleted.

| | Identifier |
|---|---|
| Entitlement | `pro` (`PRO_ENTITLEMENT_ID`) |
| Offering | `default`, the current one |
| Monthly package | `$rc_monthly` → `doplan_family_monthly` |
| Yearly package | `$rc_annual` → `doplan_family_yearly` |

Both products unlock `pro`. If no offering is marked current, the app falls back
to the first one. When Android billing is set up, it needs a **Play Store** app
with package `com.doplan.doplan` and its products in the same packages and
entitlement.

### 2. Store products

App Store Connect → Your app → Subscriptions. Use the two existing products:

| Product id | Duration | Intended price |
|---|---|---|
| `doplan_family_monthly` | 1 month | 69 SEK |
| `doplan_family_yearly` | 1 year | 499 SEK (may change) |

The price is set in App Store Connect, and the paywall shows whatever the store
returns. Before launch, check there that both prices match the table and that
the products are ready to submit. They can't be sold until the Paid Apps
agreement, tax forms and bank account are active.

Both products have a free trial of **one week** (Introductory Offers → Free →
1 week). Remove the old three-day one on the yearly product. The paywall reads the
trial from StoreKit, so no app change is needed. It is only shown to those who
can still have it, and the paywall says what is paid today. The phone reminds
three days before it ends (`lib/trialReminder.ts`). Add localisations
and the App Store review screenshot for each product.

Play Console → Monetise → Products → Subscriptions: same ids, same base plans.

### 3. App configuration

The public iOS key is already set in the EAS `production` environment, so
production builds have billing on and the free plan's limits apply. It is not set
in `preview` or `development`, where Pro features stay open. The Android key is
not set anywhere yet.

For local builds, put the keys in `.env.local` (RevenueCat → Project settings →
API keys):

```bash
EXPO_PUBLIC_REVENUECAT_IOS_KEY=appl_...
EXPO_PUBLIC_REVENUECAT_ANDROID_KEY=goog_...
```

To add a key to an EAS environment:

```bash
eas env:create --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY \
  --value goog_... --environment production --visibility plaintext
```

No Expo config plugin is needed. `react-native-purchases` is a normal native
module, so **Expo Go cannot test real purchases** (it uses RevenueCat's preview
mode); use `npx expo run:ios` / `run:android` or an EAS development build.
The dependency is pinned to `11.0.4`: RevenueCat's SDK 12 moves iOS to Swift
Package Manager, which Expo does not support reliably yet. Upgrade deliberately,
not with `npm update`.

To work on Pro screens without store products:

```bash
EXPO_PUBLIC_BILLING_DEV_UNLOCK=true   # __DEV__ only, never in EAS
```

### 4. Database

Run `supabase/family_subscriptions.sql` in the SQL editor (after
`base_schema.sql`), then:

```bash
npm run codegen
```

The code casts the two RPC names until codegen has picked them up; after
regeneration the cast in `lib/subscription.tsx` can be removed.

### 5. Webhook (production source of truth)

```bash
supabase functions deploy revenuecat-webhook --no-verify-jwt
supabase secrets set REVENUECAT_WEBHOOK_SECRET="$(openssl rand -hex 32)"
```

RevenueCat → Integrations → Webhooks → add:

- URL: `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`
- Authorization header: `Bearer <the same secret>`
- Environment: production and sandbox

The function maps purchases, renewals, trials, grace periods, cancellations,
expirations and refunds into `family_subscriptions`. Without it, the payer's app
still syncs its own row (`client_sync`), so a family works — the webhook just
makes refunds, retries and renewals authoritative and tamper-resistant.

### 6. App Store review

- The subscription group needs a review screenshot and a description of what
  Pro unlocks.
- The paywall shows price, period, trial, restore, Terms and Privacy, and the
  auto-renew disclosure, as required by guideline 3.1.2.
- Give the review account Pro without a purchase:

```sql
insert into public.family_subscriptions (user_id, status, source, expires_at)
values ('<review-user-id>', 'active', 'comp', now() + interval '10 years')
on conflict (user_id) do update
  set status = 'active', source = 'comp', expires_at = excluded.expires_at;
```

- The free tier must be usable on its own; it is (calendar, custody, chat,
  activities, contacts, expenses settled by hand).

## Testing

1. `npx expo run:ios` with the sandbox key and an App Store sandbox account
   (Settings → App Store → Sandbox Account).
2. Open **Settings → DoPlan Pro**, buy the monthly plan.
3. Check the row:

```sql
select user_id, status, source, store, product_id, expires_at
  from public.family_subscriptions;
```

4. Sign in as the co-parent of the same child and open **Expenses → Recurring**:
   it is unlocked without a purchase. In the SQL editor, `family_pro_status()` always
   returns `active = false` because `auth.uid()` is null there; to inspect the
   row, query `family_subscriptions` directly.
5. Refund or let the sandbox subscription expire; the next launch (or webhook)
   returns both accounts to free. Existing expenses remain readable.

## Failure modes

- **No key / Expo Go / web** — `billingConfigured` is false. Billing is
  disabled rather than half-on: Pro features stay open (there is no way to pay,
  so locking them would just brick the build), and the paywall shows
  "Subscriptions aren't available yet" instead of crashing. Make sure the EAS
  profiles have the keys before shipping.
- **Missing SQL** — `family_pro_status()` errors are logged once in dev and
  treated as free; the RC entitlement still works for the payer.
- **Webhook down** — client sync keeps the payer's row current; RevenueCat
  retries failed webhook deliveries.
- **Purchase pending (Ask to Buy / SCA)** — the paywall explains it; RevenueCat
  emits the event when the store confirms.
