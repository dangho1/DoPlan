/**
 * One-date exceptions to a weekly activity (DOP-98 / DOP-138).
 *
 * A row in `recurring_activity_exceptions` either cancels a single occurrence
 * (`is_cancelled`) or changes its name/time for that date only. Every screen
 * that expands a weekly activity into dates has to apply them, otherwise a
 * cancelled practice keeps showing up in that view.
 */

export interface OccurrenceExceptionRow {
  activity_id: string;
  /** `YYYY-MM-DD` */
  occurrence_date: string;
  is_cancelled: boolean;
  activity_name: string | null;
  /** `HH:MM` or `HH:MM:SS` */
  start_time: string | null;
  end_time: string | null;
  /** By a break, and not called off by hand. */
  paused?: boolean;
}

export interface OccurrenceTimes {
  name: string;
  /** `HH:MM` */
  start: string;
  /** `HH:MM` */
  end: string;
}

export type OccurrenceExceptions = Map<string, OccurrenceExceptionRow>;

export const occurrenceKey = (activityId: string, dateKey: string) =>
  `${activityId}|${dateKey}`;

export const indexOccurrenceExceptions = (
  rows: readonly OccurrenceExceptionRow[] | null | undefined,
): OccurrenceExceptions =>
  new Map(
    (rows ?? []).map((row) => [
      occurrenceKey(row.activity_id, row.occurrence_date.slice(0, 10)),
      row,
    ]),
  );

const withChanges = (base: OccurrenceTimes, exception: OccurrenceExceptionRow) => ({
  name: exception.activity_name?.trim() || base.name,
  start: exception.start_time?.slice(0, 5) || base.start,
  end: exception.end_time?.slice(0, 5) || base.end,
});

/**
 * The occurrence as it should be shown on `dateKey`, or `null` when it was
 * cancelled for that date.
 */
export const resolveOccurrence = (
  activityId: string,
  dateKey: string,
  base: OccurrenceTimes,
  exceptions: OccurrenceExceptions,
): OccurrenceTimes | null => {
  const exception = exceptions.get(occurrenceKey(activityId, dateKey));
  if (!exception) return base;
  return exception.is_cancelled ? null : withChanges(base, exception);
};

/** What was called off by hand on `dateKey`, to show it crossed out. */
export const resolveCancelled = (
  activityId: string,
  dateKey: string,
  base: OccurrenceTimes,
  exceptions: OccurrenceExceptions,
): OccurrenceTimes | null => {
  const exception = exceptions.get(occurrenceKey(activityId, dateKey));
  return exception?.is_cancelled && !exception.paused ? withChanges(base, exception) : null;
};
