import { getCustodySlots, type CustodySlot } from "./custodyDay";
import type { CustodyDrafts } from "./custodyPlan";
import type { CustodyOverride, DayTimeRanges, WeekPattern } from "./types";
import { getShiftedDate, parseDayTimeRanges } from "./utils";

export type ScheduleRow = {
  child_id: string;
  user_id: string;
  days_of_week: number[];
  day_time_ranges?: DayTimeRanges;
  week_pattern?: WeekPattern;
};

/** Whole weeks, so that every other week is exactly half. */
const SHARE_DAYS = 52 * 7;

/** What is filled in, in the shape the calendar reads schedules in. */
export const draftRows = (drafts: CustodyDrafts, childId = ""): ScheduleRow[] =>
  Object.entries(drafts)
    .filter(([, draft]) => Array.isArray(draft?.days) && draft.days.length > 0)
    .map(([user_id, draft]) => ({
      child_id: childId,
      user_id,
      days_of_week: draft.days,
      day_time_ranges: parseDayTimeRanges(draft.dayTimeRanges),
      week_pattern: draft.weekPattern,
    }));

export const ownersOf = (slots: readonly CustodySlot[]) => [
  ...new Set(slots.flatMap(({ owners }) => owners)),
];

/**
 * Who has the child during a day, one group after the other. More than one group
 * means the child changes hands that day, whether or not a time is agreed. More
 * than one person in a group means they have the child at the same time.
 */
export function getDayParts(
  childId: string,
  date: Date,
  schedules: readonly ScheduleRow[],
  overrides: readonly CustodyOverride[],
): string[][] {
  const yesterday = getCustodySlots(childId, getShiftedDate(date, "prev"), schedules, overrides);
  let before = yesterday[yesterday.length - 1]?.owners;
  const parts: string[][] = [];
  for (const { owners } of getCustodySlots(childId, date, schedules, overrides)) {
    // One of two guardians dropping out is no handover.
    if (before && owners.some((owner) => !before?.includes(owner))) {
      if (parts.length === 0) parts.push(before);
      parts.push(owners);
    } else if (parts.length === 0) {
      parts.push(owners);
    }
    before = owners;
  }
  return parts;
}

/**
 * How much of the time everyone has the child in the regular schedule, over a
 * year from `from`. In whole per cent, which add up to 100 when no hour is empty.
 */
export function getCustodyShares(
  schedules: readonly ScheduleRow[],
  from: Date,
): { id: string; percent: number }[] {
  const childId = schedules[0]?.child_id;
  if (childId === undefined) return [];

  const minutes = new Map<string, number>();
  for (let ahead = 0; ahead < SHARE_DAYS; ahead += 1) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead);
    for (const { start, end, owners } of getCustodySlots(childId, date, schedules, [])) {
      for (const id of owners) {
        minutes.set(id, (minutes.get(id) ?? 0) + (end - start) / owners.length);
      }
    }
  }

  const exact = [...minutes].map(([id, value]) => ({
    id,
    value: (value / (SHARE_DAYS * 24 * 60)) * 100,
  }));
  let left =
    Math.round(exact.reduce((sum, { value }) => sum + value, 0)) -
    exact.reduce((sum, { value }) => sum + Math.floor(value), 0);
  // What rounding down leaves goes to whoever was closest to the next one.
  return exact
    .sort((a, b) => (b.value % 1) - (a.value % 1))
    .map(({ id, value }) => ({ id, percent: Math.floor(value) + (left-- > 0 ? 1 : 0) }));
}
