import { supabase } from "@/lib/supabase";
import type { OccurrenceExceptionRow } from "./exceptions";

/**
 * Exceptions for the given weekly activities between two `YYYY-MM-DD` dates
 * (inclusive). Failure is non-fatal: a missing table (migration not applied
 * yet) must not break the calendar, it just means nothing is cancelled.
 */
export async function fetchOccurrenceExceptions(
  activityIds: readonly string[],
  fromKey: string,
  toKey: string,
): Promise<OccurrenceExceptionRow[]> {
  if (activityIds.length === 0) return [];

  const { data, error } = await supabase
    .from("recurring_activity_exceptions")
    .select(
      "activity_id, occurrence_date, is_cancelled, activity_name, start_time, end_time",
    )
    .in("activity_id", [...activityIds])
    .gte("occurrence_date", fromKey)
    .lte("occurrence_date", toKey);

  if (error) return [];
  return (data ?? []) as OccurrenceExceptionRow[];
}
