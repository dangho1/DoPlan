import { activityOccursOnDate, formatLocalDateKey, type ActivitySchedule } from "./utils";

/**
 * Double-booking check (DOP-194): does a new or pending activity overlap
 * something the same child already has? Pure, so it can be tested; the
 * database side lives in clashesApi.ts.
 */

/** A one-off event, or a repeating series given as a schedule and times of day. */
export type ClashCandidate =
  | { kind: "event"; start: Date; end: Date }
  | { kind: "series"; schedule: ActivitySchedule; startTime: string; endTime: string };

export type ExistingEvent = {
  id: string;
  activity_name: string | null;
  start_time: string;
  end_time: string;
};

export type ExistingSeries = ActivitySchedule & {
  id: string;
  activity_name: string;
  start_time: string;
  end_time: string;
};

export type ExistingException = {
  activity_id: string;
  occurrence_date: string;
  is_cancelled: boolean;
  start_time: string | null;
  end_time: string | null;
  activity_name: string | null;
};

export type Clash = { id: string; name: string; start: Date; end: Date };

export type ClashSources = {
  events: ExistingEvent[];
  series: ExistingSeries[];
  exceptions?: ExistingException[];
};

/** How far ahead a repeating activity is checked. */
export const CLASH_WEEKS = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

const atTime = (date: Date, time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour || 0, minute || 0);
};

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** All-day entries (birthdays, holidays) don't block a time of day. */
const isAllDay = (start: Date, end: Date) => end.getTime() - start.getTime() >= 23 * 60 * 60 * 1000;

const overlaps = (a: { start: Date; end: Date }, b: { start: Date; end: Date }) =>
  a.start < b.end && b.start < a.end;

/** The days a check covers: the event's day, or the series' next weeks. */
export function clashWindow(candidate: ClashCandidate, now = new Date()) {
  if (candidate.kind === "event") {
    const from = startOfDay(candidate.start);
    const to = new Date(startOfDay(candidate.end).getTime() + DAY_MS);
    return { from, to };
  }
  const today = startOfDay(now);
  const [y, m, d] = (candidate.schedule.recurrence_start ?? "").split("-").map(Number);
  const anchor = y && m && d ? new Date(y, m - 1, d) : today;
  const from = anchor > today ? anchor : today;
  return { from, to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + CLASH_WEEKS * 7) };
}

function candidateIntervals(candidate: ClashCandidate, now: Date) {
  if (candidate.kind === "event") {
    return isAllDay(candidate.start, candidate.end) ? [] : [{ start: candidate.start, end: candidate.end }];
  }
  const { from } = clashWindow(candidate, now);
  const intervals: { start: Date; end: Date }[] = [];
  for (let offset = 0; offset < CLASH_WEEKS * 7; offset++) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    if (!activityOccursOnDate(candidate.schedule, date)) continue;
    intervals.push({ start: atTime(date, candidate.startTime), end: atTime(date, candidate.endTime) });
  }
  return intervals;
}

/**
 * The child's other activities that overlap the candidate, earliest first,
 * each listed once (its first clash).
 */
export function findClashes(
  candidate: ClashCandidate,
  sources: ClashSources,
  now = new Date(),
): Clash[] {
  const intervals = candidateIntervals(candidate, now);
  const found = new Map<string, Clash>();

  for (const event of sources.events) {
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || isAllDay(start, end)) continue;
    if (intervals.some((interval) => overlaps(interval, { start, end }))) {
      found.set(`event:${event.id}`, { id: event.id, name: event.activity_name ?? "", start, end });
    }
  }

  for (const series of sources.series) {
    for (const interval of intervals) {
      const date = startOfDay(interval.start);
      if (!activityOccursOnDate(series, date)) continue;
      const ofDay = sources.exceptions?.filter(
        (item) => item.activity_id === series.id && item.occurrence_date === formatLocalDateKey(date),
      );
      // Changed for the day, and then paused by a break, is not taking place.
      if (ofDay?.some((item) => item.is_cancelled)) continue;
      const exception = ofDay?.[0];
      const occurrence = {
        start: atTime(date, exception?.start_time ?? series.start_time),
        end: atTime(date, exception?.end_time ?? series.end_time),
      };
      if (overlaps(interval, occurrence)) {
        found.set(`series:${series.id}`, {
          id: series.id,
          name: exception?.activity_name ?? series.activity_name,
          ...occurrence,
        });
        break;
      }
    }
  }

  return [...found.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}
