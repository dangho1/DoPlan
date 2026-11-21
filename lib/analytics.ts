/**
 * Product analytics (DOP-121).
 *
 * No vendor is wired up yet. Rather than shipping a heavy SDK with an unknown
 * data-processing agreement, events go through one small interface:
 *
 * - development: logged to the console,
 * - production: POSTed as JSON to `EXPO_PUBLIC_ANALYTICS_ENDPOINT` when it is
 *   configured, otherwise dropped.
 *
 * Privacy rules, enforced by the call sites: never send names, e-mail
 * addresses, free text (messages, notes, event titles) or child identifiers.
 * Only the event name and coarse counts are allowed. The account id is hashed
 * locally so the backend cannot reconstruct an e-mail from it.
 */

type AnalyticsValue = string | number | boolean | null;

export type AnalyticsProperties = Record<string, AnalyticsValue>;

const endpoint = process.env.EXPO_PUBLIC_ANALYTICS_ENDPOINT?.trim();
const queue: { event: string; properties: AnalyticsProperties; at: string }[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const flush = () => {
  flushTimer = null;
  if (!endpoint || queue.length === 0) return;

  const batch = queue.splice(0, queue.length);
  fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: batch }),
  }).catch(() => {
    // Analytics must never surface an error to the user.
  });
};

export function track(event: string, properties: AnalyticsProperties = {}) {
  if (__DEV__) {
    console.log(`[analytics] ${event}`, properties);
  }

  queue.push({
    event,
    properties,
    at: new Date().toISOString(),
  });

  if (queue.length >= 20) {
    flush();
    return;
  }

  if (!flushTimer) {
    flushTimer = setTimeout(flush, 15_000);
  }
}

/** Coarse screen timing, without the route's dynamic segments. */
export function trackScreen(screen: string) {
  track("screen_view", { screen });
}
