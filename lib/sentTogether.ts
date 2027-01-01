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

/**
 * The same schedule answered the same way for several children. They are saved
 * one after the other, so the moments differ a little. Newest first.
 */
export function groupAnsweredSchedules<
  T extends { status: string; reviewed_at: string | null; proposed_schedules: unknown },
>(rows: readonly T[]): T[][] {
  const groups: T[][] = [];
  const at = (row: T) => Date.parse(row.reviewed_at ?? "");
  const key = (row: T) => `${row.status} ${JSON.stringify(row.proposed_schedules)}`;
  for (const row of [...rows].sort((a, b) => at(b) - at(a))) {
    const group = groups.find(
      ([first]) => key(first) === key(row) && at(first) - at(row) < 60 * 1000,
    );
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups;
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

/** The same series, added in one go and not changed for only some since. */
export const seriesKey = (row: {
  created_at?: string | null;
  activity_name: string;
  start_time: string;
  end_time: string;
  days_of_week: number[];
  recurrence?: string | null;
  recurrence_start?: string | null;
  location?: string | null;
  notes?: string | null;
}): string | null =>
  row.created_at
    ? JSON.stringify([
        row.created_at,
        row.activity_name,
        row.start_time,
        row.end_time,
        row.days_of_week,
        row.recurrence ?? "",
        row.recurrence_start ?? "",
        row.location ?? "",
        row.notes ?? "",
      ])
    : null;

/** Whether an answer came after the list of answers was last looked at. */
export const isNewAnswer = (answeredAt: string, seenAt: string | null) =>
  !seenAt || Date.parse(answeredAt) > Date.parse(seenAt);
