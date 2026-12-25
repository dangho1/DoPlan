import { getCustodySlots, type CustodySlot } from "./custodyDay";
import type { CustodyDrafts } from "./custodyPlan";
import type { DayTimeRanges, WeekPattern } from "./types";
import { parseDayTimeRanges, startOfWeek } from "./utils";

/** Far enough ahead for a schedule that starts after the next school year. */
const DAYS_AHEAD = 730;
const MINUTES_PER_DAY = 24 * 60;

type ScheduleRow = {
  user_id: string;
  days_of_week: number[];
  day_time_ranges?: DayTimeRanges;
  week_pattern?: WeekPattern;
};

export type ComparedDay = {
  date: Date;
  /** Who has the child, in the order they come up during the day. */
  now: string[];
  proposed: string[];
  changed: boolean;
  /** Set when the same people have the child, but at other times. */
  times: { now: number[]; proposed: number[] } | null;
};

/** A proposal in the shape the calendar reads schedules in. */
const draftRows = (drafts: CustodyDrafts): ScheduleRow[] =>
  Object.entries(drafts)
    .filter(([, draft]) => Array.isArray(draft?.days) && draft.days.length > 0)
    .map(([user_id, draft]) => ({
      user_id,
      days_of_week: draft.days,
      day_time_ranges: parseDayTimeRanges(draft.dayTimeRanges),
      week_pattern: draft.weekPattern,
    }));

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const ownersOf = (slots: readonly CustodySlot[]) => [
  ...new Set(slots.flatMap(({ owners }) => owners)),
];

/** The times during the day when somebody starts or stops. */
const timesOf = (slots: readonly CustodySlot[]) =>
  [...new Set(slots.flatMap(({ start, end }) => [start, end]))]
    .filter((minute) => minute > 0 && minute < MINUTES_PER_DAY)
    .sort((a, b) => a - b);

/**
 * The regular schedule next to a proposed one. Changes for single days are
 * left out: they stay as they are whatever the answer is.
 */
export function compareSchedules(current: readonly ScheduleRow[], proposal: CustodyDrafts) {
  const rows = (schedules: readonly ScheduleRow[]) =>
    schedules.map((schedule) => ({ ...schedule, child_id: "" }));
  const before = rows(current);
  const after = rows(draftRows(proposal));

  const day = (date: Date): ComparedDay => {
    const nowSlots = getCustodySlots("", date, before, []);
    const proposedSlots = getCustodySlots("", date, after, []);
    const changed = JSON.stringify(nowSlots) !== JSON.stringify(proposedSlots);
    const [now, proposed] = [ownersOf(nowSlots), ownersOf(proposedSlots)];
    const samePeople = now.join() === proposed.join();
    return {
      date,
      now,
      proposed,
      changed,
      times:
        changed && samePeople
          ? { now: timesOf(nowSlots), proposed: timesOf(proposedSlots) }
          : null,
    };
  };

  return {
    /** Monday to Sunday of the week `date` is in. */
    week: (date: Date) => {
      const monday = startOfWeek(date);
      return Array.from({ length: 7 }, (_, index) => day(addDays(monday, index)));
    },
    /** The first day from `today` that the proposal changes. */
    firstChange: (today: Date): Date | null => {
      for (let ahead = 0; ahead < DAYS_AHEAD; ahead += 1) {
        const date = addDays(today, ahead);
        if (day(date).changed) return date;
      }
      return null;
    },
  };
}
