import { countRangeDays, getRangeDates, type OverrideRange } from "./overrideRange";
import { formatLocalDateInput, getDayOfWeekMondayIndex } from "./utils";

/** An event is one row, also when it lasts for several days. */
type EventTimes = { start_time: string; end_time: string };

const clock = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

const isMidnight = (date: Date) => date.getHours() === 0 && date.getMinutes() === 0;

/** Its first and last day. Ending at midnight does not touch the next day. */
export function getEventRange(event: EventTimes): OverrideRange {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const from = formatLocalDateInput(start);
  if (!(end > start)) return { from, to: from };
  return { from, to: formatLocalDateInput(new Date(end.getTime() - 1)) };
}

/** The part of the event that falls on this day as HH:MM, or null when none does. */
export function getEventOnDay(event: EventTimes, day: Date): { start: string; end: string } | null {
  const key = formatLocalDateInput(day);
  const { from, to } = getEventRange(event);
  if (key < from || key > to) return null;
  const end = new Date(event.end_time);
  const endsLater = key < to || (isMidnight(end) && end > new Date(event.start_time));
  return {
    start: key === from ? clock(new Date(event.start_time)) : "00:00",
    end: endsLater ? "23:59" : clock(end),
  };
}

/** The same times of day on other days. */
export function moveEventToRange<T extends EventTimes>(event: T, range: OverrideRange): T {
  const days = getRangeDates(range);
  if (days.length === 0) return event;
  const at = (day: Date, time: Date, extraDays = 0) =>
    new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + extraDays,
      time.getHours(),
      time.getMinutes(),
      time.getSeconds(),
    ).toISOString();
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  return {
    ...event,
    start_time: at(days[0], start),
    end_time: at(days[days.length - 1], end, isMidnight(end) && end > start ? 1 : 0),
  };
}

export type EventRepeat = "none" | "weekly" | "biweekly" | "monthly";

/**
 * The weekdays (Monday = 0) a repeating event falls on, or null when the days
 * cannot repeat as one series: over a week they would run into themselves, and
 * a monthly one follows a single date.
 */
export function getRepeatDays(range: OverrideRange, repeat: EventRepeat): number[] | null {
  const count = countRangeDays(range);
  if (count === 0 || count > (repeat === "monthly" ? 1 : 7)) return null;
  return getRangeDates(range).map(getDayOfWeekMondayIndex);
}


/** As the calendar labels it: from the first minute to the last. */
export const isAllDay = (event: { startLabel: string; endLabel: string }) =>
  event.startLabel === "00:00" && event.endLabel === "23:59";
