/**
 * Rows added in one go, for several children: each has its own row, but they
 * are saved in one statement and so get the very same `created_at`. Rows the
 * key is null for stay by themselves.
 */
export function groupSentTogether<T>(
  rows: readonly T[],
  keyOf: (row: T) => string | null,
): T[][] {
  const groups = new Map<string | T, T[]>();
  for (const row of rows) {
    const key = keyOf(row) ?? row;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

/** The same activity, added at the same moment by the same person. */
export const activityKey = (row: {
  created_at: string | null;
  user_id: string | null;
  activity_name: string | null;
  start_time: string;
}): string | null =>
  row.created_at
    ? JSON.stringify([row.created_at, row.user_id, row.activity_name, row.start_time])
    : null;

/** Whether an answer came after the list of answers was last looked at. */
export const isNewAnswer = (answeredAt: string, seenAt: string | null) =>
  !seenAt || Date.parse(answeredAt) > Date.parse(seenAt);
