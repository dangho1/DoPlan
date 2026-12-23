import { parseLocalDateInput } from "./utils";

export type RollingTurn = { guardianId: string; days: number };

/** Turns that follow each other from a start date and then begin again. */
export type RollingPlan = {
  /** "weeks" is every other week: two turns of seven days. */
  kind: "weeks" | "days";
  /** YYYY-MM-DD, the first day of the first turn. */
  start: string;
  turns: RollingTurn[];
};

export const MAX_TURN_DAYS = 14;

export const getCycleLength = (plan: RollingPlan) =>
  plan.turns.reduce((sum, turn) => sum + turn.days, 0);

// Calendar days in UTC, so daylight saving cannot shift the cycle.
const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

/** Who has the child on `date`, or null before the schedule starts. */
export function getRollingOwner(plan: RollingPlan, date: Date): string | null {
  const start = parseLocalDateInput(plan.start);
  const length = getCycleLength(plan);
  if (!start || length <= 0) return null;

  const elapsed = dayNumber(date) - dayNumber(start);
  if (elapsed < 0) return null;

  let day = elapsed % length;
  for (const turn of plan.turns) {
    if (day < turn.days) return turn.guardianId;
    day -= turn.days;
  }
  return null;
}

/** Owners for the seven days from `monday`, in the shape the week picture draws. */
export const getRollingWeek = (plan: RollingPlan, monday: Date): string[][] =>
  Array.from({ length: 7 }, (_, index) => {
    const owner = getRollingOwner(
      plan,
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index),
    );
    return owner ? [owner] : [];
  });

export const setTurnDays = (plan: RollingPlan, index: number, days: number): RollingPlan => ({
  ...plan,
  turns: plan.turns.map((turn, i) =>
    i === index ? { ...turn, days: Math.min(MAX_TURN_DAYS, Math.max(1, days)) } : turn,
  ),
});

/** Every other week, counted in days so week 53 never gives anyone two in a row. */
export const everyOtherWeek = (start: string, first: string, second: string): RollingPlan => ({
  kind: "weeks",
  start,
  turns: [
    { guardianId: first, days: 7 },
    { guardianId: second, days: 7 },
  ],
});

/** Gives a turn to someone. With two turns, picking the other one swaps them. */
export function pickTurnGuardian(plan: RollingPlan, index: number, id: string): RollingPlan {
  const current = plan.turns[index].guardianId;
  return {
    ...plan,
    turns: plan.turns.map((turn, i) => {
      if (i === index) return { ...turn, guardianId: id };
      if (plan.turns.length === 2 && turn.guardianId === id) {
        return { ...turn, guardianId: current };
      }
      return turn;
    }),
  };
}

/** The next guardian in line takes this turn. */
export function changeTurnGuardian(
  plan: RollingPlan,
  index: number,
  guardianIds: readonly string[],
): RollingPlan {
  const position = guardianIds.indexOf(plan.turns[index].guardianId);
  return pickTurnGuardian(plan, index, guardianIds[(position + 1) % guardianIds.length]);
}

/** One more turn, for whoever had the one before the last. */
export function addTurn(plan: RollingPlan): RollingPlan {
  const previous = plan.turns[plan.turns.length - 2] ?? plan.turns[plan.turns.length - 1];
  return { ...plan, turns: [...plan.turns, { ...previous }] };
}

export const removeTurn = (plan: RollingPlan, index: number): RollingPlan => ({
  ...plan,
  turns: plan.turns.filter((_, i) => i !== index),
});
