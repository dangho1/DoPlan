/** As in supabase/two_guardians.sql, which is what holds. */
export const MAX_GUARDIANS = 2;

/** Whether a child has the parents it can have. Children with an account of their own don't count. */
export const isFull = (people: readonly { isKid?: boolean }[] | undefined) =>
  (people ?? []).filter((person) => !person.isKid).length >= MAX_GUARDIANS;

/** The database says no because of the limit. */
export const isFullError = (error: unknown) =>
  (error as { message?: string } | null)?.message === "child_full";
