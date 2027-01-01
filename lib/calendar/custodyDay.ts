import {
  applyOverrideToSpans,
  getOverrideAssignee,
  getOverrideSpans,
  type OwnedSpan,
} from "./custodyRequests";
import { getRollingOwner } from "./custodyRolling";
import { readHandover, type HandoverRule } from "./handover";
import type {
  CustodyOverride,
  CustodyOverrideRequest,
  DayTimeRanges,
  WeekPattern,
} from "./types";
import {
  formatLocalDateKey,
  getDayOfWeekMondayIndex,
  getShiftedDate,
  getWeekPatternForDate,
  parseMinutes,
} from "./utils";

export const MINUTES_PER_DAY = 24 * 60;

/** Stand-in owner for an override that leaves nobody responsible. */
export const NO_ONE_ID = "override:no-one";
/** Prefix of the stand-in owner for someone who is not a guardian in the app. */
export const OTHER_PREFIX = "override:label:";

const getOverrideOwner = (
  override: Pick<CustodyOverride, "assigned_user_id" | "assigned_label">,
): string => {
  const assignee = getOverrideAssignee(override, () => undefined);
  if (assignee.kind === "parent") return assignee.userId;
  return assignee.kind === "other" ? `${OTHER_PREFIX}${assignee.name}` : NO_ONE_ID;
};

type Schedule = {
  child_id: string;
  user_id: string;
  days_of_week: number[];
  day_time_ranges?: DayTimeRanges;
  week_pattern?: WeekPattern;
};

/** A part of the day with the same people responsible throughout. */
export type CustodySlot = { start: number; end: number; owners: string[] };

export type CustodyDay = {
  owners: string[];
  /** Set when the first responsibility of the day does not start at midnight. */
  from: number | null;
  /** Set when it ends before midnight. */
  until: number | null;
  /** The child came to these owners as the day began. */
  changedOvernight: boolean;
  /** Changes of owner during the day. */
  handovers: { minute: number; owners: string[] }[];
};

const sameOwners = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((owner, index) => owner === b[index]);

const scheduleSpans = (schedule: Schedule, dayOfWeek: number): OwnedSpan[] => {
  const span = (startMinutes: number, endMinutes: number) => ({
    startMinutes,
    endMinutes,
    userId: schedule.user_id,
  });
  const range = schedule.day_time_ranges?.[dayOfWeek];
  const start = range?.start ? parseMinutes(range.start) : null;
  const end = range?.end ? parseMinutes(range.end) : null;

  if (start === null || end === null || start === end) return [span(0, MINUTES_PER_DAY)];
  // The schedule form can only say 23:59 for "until midnight".
  if (end > start) return [span(start, end === MINUTES_PER_DAY - 1 ? MINUTES_PER_DAY : end)];
  return [span(0, end), span(start, MINUTES_PER_DAY)].filter((s) => s.endMinutes > s.startMinutes);
};

/** The regular schedule alone, without changes for single days. */
const getScheduledSpans = (
  childId: string,
  date: Date,
  schedules: readonly Schedule[],
): OwnedSpan[] => {
  const rolling = schedules.find(
    (schedule) => schedule.child_id === childId && schedule.day_time_ranges?.rolling,
  )?.day_time_ranges?.rolling;
  if (rolling) {
    const owner =
      getRollingOwner(rolling, date) ??
      (rolling.previous ? getRollingOwner(rolling.previous, date) : null);
    if (owner) return [{ startMinutes: 0, endMinutes: MINUTES_PER_DAY, userId: owner }];
    if (rolling.nothingBefore) return [];
  }
  const dayOfWeek = getDayOfWeekMondayIndex(date);
  const weekPattern = getWeekPatternForDate(date);
  return schedules
    .filter((schedule) => {
      const pattern = schedule.week_pattern || "all";
      return (
        schedule.child_id === childId &&
        schedule.days_of_week.includes(dayOfWeek) &&
        (pattern === "all" || pattern === weekPattern)
      );
    })
    .flatMap((schedule) => scheduleSpans(schedule, dayOfWeek));
};

/**
 * What the guardians agreed on for the handover this day, when the weekly
 * schedule has one. After a change for single days they decide for themselves.
 */
export function getHandoverRule(
  childId: string,
  date: Date,
  schedules: readonly Schedule[],
  overrides: readonly CustodyOverride[],
): HandoverRule | null {
  const rule = schedules
    .filter((schedule) => schedule.child_id === childId)
    .flatMap((schedule) => readHandover(schedule.day_time_ranges?.handover) ?? [])[0];
  if (!rule) return null;

  const yesterday = getShiftedDate(date, "prev");
  const yesterdayKey = formatLocalDateKey(yesterday);
  if (overrides.some((o) => o.child_id === childId && o.date.slice(0, 10) === yesterdayKey)) {
    return null;
  }
  const before = getScheduledSpans(childId, yesterday, schedules);
  const after = getScheduledSpans(childId, date, schedules);
  const wholeDays = [...before, ...after].every(
    (span) => span.startMinutes === 0 && span.endMinutes === MINUTES_PER_DAY,
  );
  const someoneNew = after.some(({ userId }) => !before.some((span) => span.userId === userId));
  return before.length > 0 && wholeDays && someoneNew ? rule : null;
}

/**
 * Who has one child through one day: the weekly schedule with an approved
 * one-off change on top (DOP-139). Hours nobody is scheduled for are left out.
 */
export function getCustodySlots(
  childId: string,
  date: Date,
  schedules: readonly Schedule[],
  overrides: readonly CustodyOverride[],
): CustodySlot[] {
  const dateKey = formatLocalDateKey(date);
  let spans = getScheduledSpans(childId, date, schedules);

  const rule = getHandoverRule(childId, date, schedules, overrides);
  const minute = rule?.kind === "custom" ? parseMinutes(rule.time) : null;
  if (minute) {
    // Whoever had the child yesterday still does until then.
    spans = [
      ...getScheduledSpans(childId, getShiftedDate(date, "prev"), schedules).map((span) => ({
        ...span,
        endMinutes: minute,
      })),
      ...spans.map((span) => ({ ...span, startMinutes: minute })),
    ];
  }

  for (const override of overrides) {
    if (override.child_id !== childId || override.date.slice(0, 10) !== dateKey) continue;
    spans = applyOverrideToSpans(spans, getOverrideSpans(override), getOverrideOwner(override));
  }

  // Cut the day wherever somebody starts or stops, then join equal neighbours.
  const edges = [...new Set(spans.flatMap((s) => [s.startMinutes, s.endMinutes]))].sort(
    (a, b) => a - b,
  );
  const slots: CustodySlot[] = [];
  for (let index = 0; index < edges.length - 1; index += 1) {
    const [start, end] = [edges[index], edges[index + 1]];
    const owners = [
      ...new Set(
        spans
          .filter((s) => s.startMinutes <= start && s.endMinutes >= end)
          .map((s) => s.userId),
      ),
    ].sort();
    if (owners.length === 0) continue;

    const last = slots[slots.length - 1];
    if (last && last.end === start && sameOwners(last.owners, owners)) last.end = end;
    else slots.push({ start, end, owners });
  }
  return slots;
}

/**
 * Who would have the child if a change nobody has answered yet is approved.
 * Until then the calendar goes by what already applies.
 */
export function getAskedOwners(
  request: Pick<
    CustodyOverrideRequest,
    "child_id" | "is_removal" | "assigned_user_id" | "assigned_label"
  >,
  date: Date,
  schedules: readonly Schedule[],
): string[] {
  if (!request.is_removal) return [getOverrideOwner(request)];
  // Back to the regular schedule.
  const slots = getCustodySlots(request.child_id, date, schedules, []);
  return slots.length > 0 ? [...new Set(slots.flatMap(({ owners }) => owners))] : [NO_ONE_ID];
}

/** The day in words-ready form. `previous` is the day before, for handovers. */
export function describeCustodyDay(
  slots: readonly CustodySlot[],
  previous: readonly CustodySlot[],
): CustodyDay | null {
  if (slots.length === 0) return null;
  const [first] = slots;

  const handovers: CustodyDay["handovers"] = [];
  let before = previous[previous.length - 1]?.owners;
  for (const slot of slots) {
    // Somebody new takes over. One of two guardians dropping out is no handover.
    if (before && slot.owners.some((owner) => !before?.includes(owner))) {
      handovers.push({ minute: slot.start, owners: slot.owners });
    }
    before = slot.owners;
  }

  return {
    owners: first.owners,
    from: first.start > 0 ? first.start : null,
    until: first.end < MINUTES_PER_DAY ? first.end : null,
    changedOvernight: handovers[0]?.minute === 0,
    handovers: handovers.filter((handover) => handover.minute > 0),
  };
}

export type CurrentHolders = {
  /** Everyone responsible at some point, in the order they come up. */
  holders: string[];
  /** Set when one and the same person has the child all of the time. */
  sole: string | null;
};

/** Who already has one child during these days, before anything is changed. */
export function getCurrentHolders(
  childId: string,
  dates: readonly Date[],
  schedules: readonly Schedule[],
  overrides: readonly CustodyOverride[],
): CurrentHolders {
  const days = dates.map((date) => getCustodySlots(childId, date, schedules, overrides));
  const holders = [...new Set(days.flat().flatMap((slot) => slot.owners))];
  const covered = days.every(
    (slots) =>
      slots.every((slot) => slot.owners.length === 1) &&
      slots.reduce((sum, slot) => sum + slot.end - slot.start, 0) === MINUTES_PER_DAY,
  );
  return { holders, sole: holders.length === 1 && covered && days.length > 0 ? holders[0] : null };
}

/** Whoever the children come from when `takerId` takes over; nobody in it: NO_ONE_ID. */
export function getGivers(
  current: readonly CurrentHolders[],
  takerId: string | null | undefined,
): string[] {
  const holders = [...new Set(current.flatMap((item) => item.holders))];
  const others = holders.filter((id) => id !== takerId);
  if (others.length > 0) return others;
  return holders.length > 0 ? holders : [NO_ONE_ID];
}
