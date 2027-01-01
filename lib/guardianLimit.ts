/** As in supabase/guardian_limit.sql, which is what holds. */
export const FREE_GUARDIANS = 2;
export const PRO_GUARDIANS = 4;

/** Why nobody more can join a child: it takes Pro, or there are as many as there can be. */
export type FullReason = "child_needs_pro" | "child_full";

/** Null while there is room. Children with an account of their own don't count. */
export function whyFull(
  people: readonly { isKid?: boolean }[] | undefined,
  places: number,
): FullReason | null {
  if ((people ?? []).filter((person) => !person.isKid).length < places) return null;
  return places < PRO_GUARDIANS ? "child_needs_pro" : "child_full";
}

/** The reason the database gave, when that is why it said no. */
export function fullReasonOf(error: unknown): FullReason | null {
  const message = (error as { message?: string } | null)?.message;
  return message === "child_needs_pro" || message === "child_full" ? message : null;
}
