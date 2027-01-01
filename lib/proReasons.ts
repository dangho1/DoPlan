/** What Pro adds, in the order it is told. */
export const PRO_REASONS = ["receipts", "recurring", "swish", "adults", "groups", "import"] as const;

export type ProReason = (typeof PRO_REASONS)[number];

/**
 * What the paywall says: what somebody just tried to do as the title, and then
 * the rest. Swish only where it is used.
 */
export function proPitch(
  reason: string | undefined,
  hasSwish: boolean,
): { title: ProReason | null; rest: ProReason[] } {
  const all = PRO_REASONS.filter((one) => one !== "swish" || hasSwish);
  const title = all.find((one) => one === reason) ?? null;
  return { title, rest: all.filter((one) => one !== title) };
}
