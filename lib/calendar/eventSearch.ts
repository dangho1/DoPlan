import { resolveOccurrence, type OccurrenceExceptions } from "./exceptions";
import { formatLocalDateKey, nextOccurrence, type ActivitySchedule } from "./utils";

type Series = ActivitySchedule & {
  id: string;
  child_id: string;
  activity_name: string;
  start_time: string;
  end_time: string;
};

/** Search results must open a day that actually shows the matching title. */
export function nextSearchHit(
  activity: Series,
  query: string,
  exceptions: OccurrenceExceptions,
  now: Date,
) {
  const needle = query.toLowerCase();
  if (!activity.activity_name.toLowerCase().includes(needle) &&
      !Array.from(exceptions.values()).some((row) =>
        row.activity_id === activity.id && row.activity_name?.toLowerCase().includes(needle))) {
    return null;
  }
  const base = {
    name: activity.activity_name,
    start: activity.start_time.slice(0, 5),
    end: activity.end_time.slice(0, 5),
  };
  const occurrenceOn = (date: Date) =>
    resolveOccurrence(activity.id, formatLocalDateKey(date), base, exceptions);
  const date = nextOccurrence(activity, (day) => {
    const occurrence = occurrenceOn(day);
    return occurrence?.name.toLowerCase().includes(needle) ? occurrence.start : null;
  }, now);
  if (!date) return null;
  return {
    id: `recurring-${activity.id}`,
    name: occurrenceOn(date)!.name,
    childId: activity.child_id,
    startTime: date.toISOString(),
    recurring: true,
  };
}
