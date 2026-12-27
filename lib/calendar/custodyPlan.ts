import type { CustodyDraft, WeekPattern } from "./types";
import { readHandover, type HandoverRule } from "./handover";
import { plainRolling, readRolling, type RollingPlan, type SavedRolling } from "./rollingPlan";
import { getWeekPatternForDate } from "./utils";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WHOLE_DAY = { start: "00:00", end: "23:59" };

export type CustodyDrafts = Record<string, CustodyDraft>;

/** The two ways of sharing that need no times or week numbers to explain. */
export type SimpleCustodyPlan =
  | { kind: "alternating"; odd: string; even: string }
  /** Who has the child on each day, Monday first. Null is nobody. */
  | { kind: "weekdays"; owners: (string | null)[] };

const activeDrafts = (drafts: CustodyDrafts) =>
  Object.entries(drafts).filter(([, draft]) => draft.days.length > 0);

export const isEmptyCustodyPlan = (drafts: CustodyDrafts) => activeDrafts(drafts).length === 0;

/** False as soon as anyone has their own times on a day. */
export const hasOnlyWholeDays = (drafts: CustodyDrafts) =>
  activeDrafts(drafts).every(([, draft]) =>
    draft.days.every((day) => {
      const range = draft.dayTimeRanges[day] ?? WHOLE_DAY;
      return range.start === WHOLE_DAY.start && range.end === WHOLE_DAY.end;
    }),
  );

/** The rule in a proposal or saved schedule; everyone in it has the same. */
export const getDraftsHandover = (drafts: CustodyDrafts): HandoverRule | null =>
  activeDrafts(drafts).flatMap(([, draft]) => readHandover(draft.dayTimeRanges.handover) ?? [])[0] ??
  null;

export const getDraftsRolling = (drafts: CustodyDrafts): SavedRolling | null =>
  activeDrafts(drafts).flatMap(([, draft]) => readRolling(draft.dayTimeRanges.rolling) ?? [])[0] ??
  null;

/**
 * A rolling schedule as a proposal. `current` is what applies now, by days and
 * by turns, and keeps applying until the new one starts.
 */
export function rollingToDrafts(
  plan: RollingPlan,
  guardianIds: readonly string[],
  current: CustodyDrafts,
  currentRolling: SavedRolling | null,
  today: string,
): CustodyDrafts {
  const nothingBefore = currentRolling ? currentRolling.nothingBefore : isEmptyCustodyPlan(current);
  // One that never began is not what applied before.
  const previous =
    currentRolling && currentRolling.start > today
      ? currentRolling.previous
      : (plainRolling(currentRolling) ?? undefined);
  const rolling: SavedRolling = {
    ...plan,
    ...(previous ? { previous } : {}),
    ...(nothingBefore ? { nothingBefore: true as const } : {}),
  };
  // The first turn can be for somebody who has not joined yet.
  const first = plan.turns[0].guardianId;
  const holder = guardianIds.includes(first) ? first : guardianIds[0];
  const days: CustodyDrafts = isEmptyCustodyPlan(current)
    ? planToDrafts(
        { kind: "weekdays", owners: ALL_DAYS.map(() => holder) },
        guardianIds,
      )
    : current;
  return Object.fromEntries(
    Object.entries(days).map(([id, draft]) => [
      id,
      draft.days.length > 0
        ? { ...draft, dayTimeRanges: { ...draft.dayTimeRanges, rolling } }
        : draft,
    ]),
  );
}

/** Own times say when each handover is, so a rule only goes with whole days. */
export const withHandover = (drafts: CustodyDrafts, rule: HandoverRule): CustodyDrafts => {
  const wholeDays = hasOnlyWholeDays(drafts) || getDraftsRolling(drafts) !== null;
  const saved = wholeDays ? readHandover({ ...rule, note: rule.note.trim() }) : null;
  return Object.fromEntries(
    Object.entries(drafts).map(([id, draft]) => {
      const { handover: _old, ...days } = draft.dayTimeRanges;
      return [id, { ...draft, dayTimeRanges: saved && draft.days.length > 0 ? { ...days, handover: saved } : days }];
    }),
  );
};

/** The simple plan these drafts amount to, or null when they say more than one can. */
export function readSimplePlan(drafts: CustodyDrafts): SimpleCustodyPlan | null {
  const active = activeDrafts(drafts);
  if (active.length === 0) return null;

  if (!hasOnlyWholeDays(drafts)) return null;

  if (active.every(([, draft]) => draft.weekPattern === "all")) {
    const owners: (string | null)[] = ALL_DAYS.map(() => null);
    for (const [id, draft] of active) {
      for (const day of new Set(draft.days)) {
        if (owners[day] !== null) return null;
        owners[day] = id;
      }
    }
    return { kind: "weekdays", owners };
  }

  const odd = active.filter(([, draft]) => draft.weekPattern === "odd");
  const even = active.filter(([, draft]) => draft.weekPattern === "even");
  const wholeWeeks = active.every(([, draft]) => new Set(draft.days).size === 7);
  if (active.length === 2 && odd.length === 1 && even.length === 1 && wholeWeeks) {
    return { kind: "alternating", odd: odd[0][0], even: even[0][0] };
  }
  return null;
}

/** Drafts for every guardian, in the shape the custody form saves. */
export function planToDrafts(
  plan: SimpleCustodyPlan,
  guardianIds: readonly string[],
): CustodyDrafts {
  const draft = (days: number[], weekPattern: WeekPattern): CustodyDraft => ({
    days,
    dayTimeRanges: Object.fromEntries(days.map((day) => [day, { ...WHOLE_DAY }])),
    weekPattern,
  });

  return Object.fromEntries(
    guardianIds.map((id) => {
      if (plan.kind === "weekdays") {
        return [id, draft(ALL_DAYS.filter((day) => plan.owners[day] === id), "all")];
      }
      if (plan.odd === id) return [id, draft([...ALL_DAYS], "odd")];
      if (plan.even === id) return [id, draft([...ALL_DAYS], "even")];
      return [id, draft([], "all")];
    }),
  );
}

/** Everyone who has the child on each day of the week `date` is in, earliest first. */
export function getWeekOwners(drafts: CustodyDrafts, date: Date): string[][] {
  const pattern = getWeekPatternForDate(date);
  return ALL_DAYS.map((day) =>
    activeDrafts(drafts)
      .filter(
        ([, draft]) =>
          draft.days.includes(day) &&
          (draft.weekPattern === "all" || draft.weekPattern === pattern),
      )
      .sort(([, a], [, b]) =>
        (a.dayTimeRanges[day]?.start ?? "").localeCompare(b.dayTimeRanges[day]?.start ?? ""),
      )
      .map(([id]) => id),
  );
}

/** Whether two people have the child at the same time some day in the week of `date`. */
export function hasOverlap(drafts: CustodyDrafts, date: Date): boolean {
  return getWeekOwners(drafts, date).some((owners, day) =>
    // Earliest first, so an overlap always shows between neighbours.
    owners.some((id, index) => {
      if (index === 0) return false;
      const start = drafts[id].dayTimeRanges[day]?.start ?? WHOLE_DAY.start;
      const previousEnd = drafts[owners[index - 1]].dayTimeRanges[day]?.end ?? WHOLE_DAY.end;
      return start < previousEnd;
    }),
  );
}
