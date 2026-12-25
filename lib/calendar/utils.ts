import { readHandover } from "./handover";
import { readRolling } from "./rollingPlan";
import type {
    CalendarDayCell,
    CalendarEvent,
    DayTimeRanges,
    LaidOutDayEvent,
    WeekPattern,
} from "./types";

export const parseDayTimeRanges = (value: unknown): DayTimeRanges => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return {};
    }

    const result: DayTimeRanges = {};
    for (const [key, range] of Object.entries(value as Record<string, unknown>)) {
        const dayOfWeek = Number(key);
        if (
            Number.isNaN(dayOfWeek) ||
            !range ||
            typeof range !== "object" ||
            typeof (range as any).start !== "string" ||
            typeof (range as any).end !== "string"
        ) {
            continue;
        }
        result[dayOfWeek] = { start: (range as any).start, end: (range as any).end };
    }
    const handover = readHandover((value as { handover?: unknown }).handover);
    if (handover) result.handover = handover;
    const rolling = readRolling((value as { rolling?: unknown }).rolling);
    if (rolling) result.rolling = rolling;
    return result;
};

export const getDayOfWeekMondayIndex = (date: Date) => (date.getDay() + 6) % 7;

export type ActivitySchedule = {
  days_of_week: number[];
  recurrence?: string | null;
  recurrence_start?: string | null;
};

export function activityOccursOnDate(activity: ActivitySchedule, date: Date) {
  const start = parseLocalDateInput(activity.recurrence_start ?? "");
  if (start && date < start) return false;
  if (activity.recurrence === "monthly") {
    // Clamp to the last day of short months without shifting the original date.
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return !!start && date.getDate() === Math.min(start.getDate(), last.getDate());
  }
  if (!activity.days_of_week.includes(getDayOfWeekMondayIndex(date))) return false;
  if (activity.recurrence !== "biweekly") return true;
  if (!start) return false;
  // Compare calendar days in UTC so local DST changes cannot shift the cycle.
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  return (day(date) - day(start)) % 14 < 7;
}

export function nextOccurrence(
  activity: ActivitySchedule,
  timeForDate: (date: Date) => string | null,
  now = new Date(),
) {
  const start = parseLocalDateInput(activity.recurrence_start ?? "");
  const base = start && start > now ? start : now;
  // Allow for cancelled occurrences, including monthly ones.
  for (let offset = 0; offset <= 366; offset++) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    if (!activityOccursOnDate(activity, date)) continue;
    const time = timeForDate(date);
    if (!time) continue;
    const [hour, minute] = time.split(":").map(Number);
    date.setHours(hour, minute, 0, 0);
    if (date > now) return date;
  }
  return null;
}

export function suggestedEnd(start: string, previous: string, end: string) {
  const plusHour = (time: string) => time.startsWith("23:")
    ? "23:59"
    : String(Number(time.slice(0, 2)) + 1).padStart(2, "0") + time.slice(2);
  return start >= end || end === plusHour(previous) ? plusHour(start) : end;
}

export const getDaysInMonth = (date: Date): CalendarDayCell[] => {
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const daysInMonth = lastDay.getDate();
  const startingDayOfWeek = firstDay.getDay();

  const days: CalendarDayCell[] = [];

  const prevMonthLastDay = new Date(year, month, 0).getDate();
  const prevMonthDays = startingDayOfWeek === 0 ? 6 : startingDayOfWeek - 1;
  for (let i = prevMonthDays; i > 0; i--) {
    days.push({
      date: new Date(year, month - 1, prevMonthLastDay - i + 1),
      isCurrentMonth: false,
    });
  }

  for (let i = 1; i <= daysInMonth; i++) {
    days.push({
      date: new Date(year, month, i),
      isCurrentMonth: true,
    });
  }

  const remainingDays = 42 - days.length;
  for (let i = 1; i <= remainingDays; i++) {
    days.push({
      date: new Date(year, month + 1, i),
      isCurrentMonth: false,
    });
  }

  return days;
};

export const formatLocalDateInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const formatLocalDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const formatLocalTimeOfDay = (date: Date) => {
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");
    return `${hours}:${minutes}:${seconds}`;
};

export const parseLocalDateInput = (text: string) => {
  const trimmed = text.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
};

export const formatMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** For a label in the middle of a sentence. */
export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export const parseMinutes = (time: string) => {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
};

export const isMinuteInRange = (
  minuteOfDay: number,
  start: string,
  end: string,
) => {
  const startMinutes = parseMinutes(start);
  const endMinutes = parseMinutes(end);
  if (startMinutes === null || endMinutes === null) return true;

  if (startMinutes === endMinutes) {
    return true;
  }

  if (endMinutes > startMinutes) {
    return minuteOfDay >= startMinutes && minuteOfDay < endMinutes;
  }

  return minuteOfDay >= startMinutes || minuteOfDay < endMinutes;
};

export const getMinuteOfDayForCustody = (date: Date) =>
  date.getHours() === 0 && date.getMinutes() === 0
    ? 12 * 60
    : date.getHours() * 60 + date.getMinutes();

export const getIsoWeekNumber = (date: Date): number => {
  const utcDate = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  return Math.ceil(
    ((utcDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
};

export const getWeekPatternForDate = (date: Date): WeekPattern =>
  getIsoWeekNumber(date) % 2 === 0 ? "even" : "odd";

/** Monday 00:00 of the week containing `date`. */
export const startOfWeek = (date: Date) => {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - getDayOfWeekMondayIndex(monday));
  return monday;
};

export const getShiftedDate = (baseDate: Date, direction: "prev" | "next") => {
  const nextDate = new Date(baseDate);
  if (direction === "prev") {
    nextDate.setDate(nextDate.getDate() - 1);
  } else {
    nextDate.setDate(nextDate.getDate() + 1);
  }
  return nextDate;
};

export const layoutDayEvents = (
  dayEvents: CalendarEvent[],
): LaidOutDayEvent[] => {
  const parsedDayEvents = dayEvents
    .filter((event) => !isAllDayEvent(event))
    .map((event) => {
      const startTimeStr = event.start_time.includes("T")
        ? formatLocalTimeOfDay(new Date(event.start_time))
        : event.start_time;
      const endTimeStr = event.end_time.includes("T")
        ? formatLocalTimeOfDay(new Date(event.end_time))
        : event.end_time;

      const [startHour, startMin] = startTimeStr.split(":").map(Number);
      const [endHour, endMin] = endTimeStr.split(":").map(Number);
      const startMinutes = startHour * 60 + startMin;
      const rawEndMinutes = endHour * 60 + endMin;
      const endMinutes = Math.max(startMinutes + 15, rawEndMinutes);

      return {
        event,
        startTimeStr,
        endTimeStr,
        startMinutes,
        endMinutes,
        durationMinutes: Math.max(15, endMinutes - startMinutes),
      };
    })
    .sort(
      (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
    );

  const laidOutEvents: LaidOutDayEvent[] = [];

  const flushOverlapGroup = (
    overlapGroup: Array<{
      event: CalendarEvent;
      startTimeStr: string;
      endTimeStr: string;
      startMinutes: number;
      endMinutes: number;
      durationMinutes: number;
    }>,
  ) => {
    if (overlapGroup.length === 0) return;

    const columnEndMinutes: number[] = [];
    const placed = overlapGroup.map((item) => {
      let columnIndex = columnEndMinutes.findIndex(
        (columnEnd) => item.startMinutes >= columnEnd,
      );

      if (columnIndex === -1) {
        columnIndex = columnEndMinutes.length;
        columnEndMinutes.push(item.endMinutes);
      } else {
        columnEndMinutes[columnIndex] = item.endMinutes;
      }

      return {
        ...item,
        columnIndex,
      };
    });

    const columnCount = Math.max(1, columnEndMinutes.length);
    placed.forEach((item) => {
      laidOutEvents.push({
        event: item.event,
        startTimeStr: item.startTimeStr,
        endTimeStr: item.endTimeStr,
        startMinutes: item.startMinutes,
        durationMinutes: item.durationMinutes,
        columnIndex: item.columnIndex,
        columnCount,
      });
    });
  };

  let overlapGroup: Array<{
    event: CalendarEvent;
    startTimeStr: string;
    endTimeStr: string;
    startMinutes: number;
    endMinutes: number;
    durationMinutes: number;
  }> = [];
  let overlapGroupMaxEnd = -1;

  parsedDayEvents.forEach((item) => {
    if (overlapGroup.length > 0 && item.startMinutes >= overlapGroupMaxEnd) {
      flushOverlapGroup(overlapGroup);
      overlapGroup = [];
      overlapGroupMaxEnd = -1;
    }

    overlapGroup.push(item);
    overlapGroupMaxEnd = Math.max(overlapGroupMaxEnd, item.endMinutes);
  });
  flushOverlapGroup(overlapGroup);

  return laidOutEvents;
};

export const isAllDayEvent = (event: CalendarEvent) => {
  if (!event.start_time.includes("T") || !event.end_time.includes("T")) {
    return false;
  }

  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }

  if (formatLocalDateKey(start) !== formatLocalDateKey(end)) {
    return false;
  }

  const durationMs = end.getTime() - start.getTime();
  const twentyThreeHoursMs = 23 * 60 * 60 * 1000;
  const twentyFiveHoursMs = 25 * 60 * 60 * 1000;
  return durationMs >= twentyThreeHoursMs && durationMs <= twentyFiveHoursMs;
};
