import { notRemoved } from "@/lib/removals";
import { supabase } from "@/lib/supabase";
import { PAUSING_BREAK_TYPE, pausedOccurrences } from "./breaks";
import type { OccurrenceExceptionRow } from "./exceptions";
import { PERSONAL_ID } from "./personal";
import { getShiftedDate, parseLocalDateInput } from "./utils";

type Series = { id: string; child_id: string | null };

/**
 * What a break cancels between two `YYYY-MM-DD` dates (inclusive). Only once it
 * is approved: until then the activities take place.
 */
export async function fetchPausedOccurrences(
  activities: readonly Series[],
  fromKey: string,
  toKey: string,
): Promise<OccurrenceExceptionRow[]> {
  const from = parseLocalDateInput(fromKey);
  const to = parseLocalDateInput(toKey);
  // Breaks are the children's; nothing of your own is paused by one.
  const childIds = [
    ...new Set(
      activities.flatMap(({ child_id }) => (child_id && child_id !== PERSONAL_ID ? [child_id] : [])),
    ),
  ];
  if (childIds.length === 0 || !from || !to) return [];

  const { data, error } = await supabase
    .from("calendar_events")
    .select("id, child_id, start_time, end_time")
    .eq("event_type", PAUSING_BREAK_TYPE)
    .eq("approval_status", "approved")
    .in("child_id", childIds)
    .gt("end_time", from.toISOString())
    .lt("start_time", getShiftedDate(to, "next").toISOString());

  return error ? [] : pausedOccurrences(activities, notRemoved(data ?? []));
}

/**
 * Exceptions for the given weekly activities between two `YYYY-MM-DD` dates
 * (inclusive), with the days they are paused last, as those go first. Failure is
 * non-fatal: a missing table (migration not applied yet) must not break the
 * calendar, it just means nothing is cancelled.
 */
export async function fetchOccurrenceExceptions(
  activities: readonly Series[],
  fromKey: string,
  toKey: string,
): Promise<OccurrenceExceptionRow[]> {
  if (activities.length === 0) return [];

  const [{ data, error }, paused] = await Promise.all([
    supabase
      .from("recurring_activity_exceptions")
      .select(
        "activity_id, occurrence_date, is_cancelled, activity_name, start_time, end_time",
      )
      .in("activity_id", activities.map((activity) => activity.id))
      .gte("occurrence_date", fromKey)
      .lte("occurrence_date", toKey),
    fetchPausedOccurrences(activities, fromKey, toKey),
  ]);

  return [...(error ? [] : ((data ?? []) as OccurrenceExceptionRow[])), ...paused];
}
