import { planToDrafts, readSimplePlan } from "./calendar/custodyPlan";
import type { CustodyDraft } from "./calendar/types";
import { getWeekPatternForDate, startOfWeek } from "./calendar/utils";

/** When the children are with you. The other parent is asked about their part later. */
export type Living =
  | { kind: "alternating"; mineThisWeek: boolean }
  /** Monday is 0. */
  | { kind: "weekdays"; days: number[] }
  | { kind: "always" }
  | { kind: "later" };

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const ME = "me";
const OTHER = "other";

export const isAnswered = (living: Living | null): living is Living =>
  !!living && (living.kind !== "weekdays" || living.days.length > 0);

/** Your own part of the schedule, or null when it is left for later. */
export function livingDraft(living: Living, today: Date): CustodyDraft | null {
  if (living.kind === "later") return null;
  if (living.kind === "alternating") {
    const isOdd = getWeekPatternForDate(today) === "odd";
    const oddIsMine = isOdd === living.mineThisWeek;
    return planToDrafts(
      { kind: "alternating", odd: oddIsMine ? ME : OTHER, even: oddIsMine ? OTHER : ME },
      [ME],
    )[ME];
  }
  const days = living.kind === "always" ? ALL_DAYS : living.days;
  if (days.length === 0) return null;
  return planToDrafts(
    { kind: "weekdays", owners: ALL_DAYS.map((day) => (days.includes(day) ? ME : null)) },
    [ME],
  )[ME];
}

/** The time that is left for the other parent, or null when that is not plain to see. */
export function restOfTheTime(mine: CustodyDraft): CustodyDraft | null {
  if (mine.dayTimeRanges.rolling) return null;
  const drafts = { [ME]: mine };
  const whole = (days: number[], weekPattern: CustodyDraft["weekPattern"]): CustodyDraft => ({
    days,
    dayTimeRanges: Object.fromEntries(
      days.map((day) => [day, { start: "00:00", end: "23:59" }]),
    ),
    weekPattern,
  });

  if (mine.weekPattern === "all") {
    const plan = readSimplePlan(drafts);
    if (plan?.kind !== "weekdays") return null;
    const free = ALL_DAYS.filter((day) => plan.owners[day] === null);
    return free.length > 0 ? whole(free, "all") : null;
  }
  // Whole weeks only: with part of a week, nobody has said who has the rest of it.
  const asEveryWeek = readSimplePlan({ [ME]: { ...mine, weekPattern: "all" } });
  if (asEveryWeek?.kind !== "weekdays" || asEveryWeek.owners.includes(null)) return null;
  return whole([...ALL_DAYS], mine.weekPattern === "odd" ? "even" : "odd");
}

/** The first of the coming weeks that is odd or even like the one before it, at a New Year. */
export function doubledWeek(today: Date, weeksAhead: number): Date | null {
  const monday = startOfWeek(today);
  const week = (offset: number) =>
    new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset * 7);
  for (let offset = 1; offset <= weeksAhead; offset++) {
    if (getWeekPatternForDate(week(offset)) === getWeekPatternForDate(week(offset - 1))) {
      return week(offset);
    }
  }
  return null;
}

/** Adds a name unless it is empty or, whatever the capitals, already there. */
export function addName(names: readonly string[], typed: string): string[] | "duplicate" {
  const name = typed.trim().replace(/\s+/g, " ");
  if (!name) return [...names];
  return names.some((item) => item.toLowerCase() === name.toLowerCase())
    ? "duplicate"
    : [...names, name];
}
