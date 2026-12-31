import { getEventRange } from "./eventDays";
import type { OccurrenceExceptionRow } from "./exceptions";
import { getRangeDates } from "./overrideRange";
import { activityOccursOnDate, formatLocalDateKey, type ActivitySchedule } from "./utils";

/** Days off, such as a school holiday. An event of its own kind, over whole days. */
export const BREAK_TYPE = "school_break";
/** The same, with nothing that repeats for the child on those days. */
export const PAUSING_BREAK_TYPE = "school_break_paused";
export const BREAK_TYPES = [BREAK_TYPE, PAUSING_BREAK_TYPE];

type Typed = { event_type?: string | null };

export const breakType = (pauses: boolean) => (pauses ? PAUSING_BREAK_TYPE : BREAK_TYPE);
export const isBreak = (event: Typed) => BREAK_TYPES.includes(event.event_type ?? "");
export const pausesActivities = (event: Typed) => event.event_type === PAUSING_BREAK_TYPE;

/** Whether somebody shown is off that day, which gives it a red number. */
export const isDayOff = (
  events: readonly { isBreak?: boolean; isDeclined?: boolean; isLapsed?: boolean }[],
) => events.some((event) => !!event.isBreak && !event.isDeclined && !event.isLapsed);

/**
 * What the breaks cancel, as if each day had been cancelled by hand. Worked out
 * every time, so moving or deleting the break brings the activities back.
 */
export const pausedOccurrences = (
  activities: readonly { id: string; child_id: string | null }[],
  breaks: readonly { child_id: string | null; start_time: string; end_time: string }[],
): OccurrenceExceptionRow[] =>
  breaks.flatMap((item) => {
    const days = getRangeDates(getEventRange(item)).map(formatLocalDateKey);
    return activities
      .filter((activity) => activity.child_id === item.child_id)
      .flatMap((activity) =>
        days.map((day) => ({
          activity_id: activity.id,
          occurrence_date: day,
          is_cancelled: true,
          paused: true,
          activity_name: null,
          start_time: null,
          end_time: null,
        })),
      );
  });

/** The names of what repeats for these children on any of the days, each once. */
export const namesToPause = (
  activities: readonly (ActivitySchedule & { child_id: string; activity_name: string })[],
  childIds: readonly string[],
  range: { from: string; to: string },
): string[] => {
  const days = getRangeDates(range);
  return [
    ...new Set(
      activities
        .filter(
          (activity) =>
            childIds.includes(activity.child_id) &&
            days.some((day) => activityOccursOnDate(activity, day)),
        )
        .map((activity) => activity.activity_name.trim()),
    ),
  ];
};
