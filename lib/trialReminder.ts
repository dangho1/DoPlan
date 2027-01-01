import type { ProStatus } from "@/lib/billing";

const HOUR = 10;

/**
 * When to say that a free trial is about to become a paid one: in the morning
 * three days before, or two for a short trial. Apple wants to hear of it a day
 * before the end, so later than that is no use. Null when nothing will be paid.
 */
export function trialReminderAt(
  status: Pick<ProStatus, "active" | "inTrial" | "willRenew" | "expiresAt">,
  now: Date,
): Date | null {
  if (!status.active || !status.inTrial || !status.willRenew || !status.expiresAt) return null;
  const end = new Date(status.expiresAt);
  if (Number.isNaN(end.getTime())) return null;
  for (const days of [3, 2]) {
    const at = new Date(end.getFullYear(), end.getMonth(), end.getDate() - days, HOUR);
    if (at > now) return at;
  }
  return null;
}
