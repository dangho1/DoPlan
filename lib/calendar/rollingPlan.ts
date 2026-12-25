/** What a rolling schedule looks like when it is saved. The maths is in custodyRolling.ts. */

export type RollingTurn = { guardianId: string; days: number };

/** Turns that follow each other from a start date and then begin again. */
export type RollingPlan = {
  /** "weeks" is every other week: two turns of seven days. */
  kind: "weeks" | "days";
  /** YYYY-MM-DD, the first day of the first turn. */
  start: string;
  turns: RollingTurn[];
};

/**
 * Saved with the days in the schedule. Those days are the ones that applied
 * before it, and still do for dates before `start`.
 */
export type SavedRolling = RollingPlan & {
  /** The rolling one it replaced. */
  previous?: RollingPlan;
  /** There was no schedule before; the days are only there to have something to save. */
  nothingBefore?: true;
};

export const MAX_TURN_DAYS = 14;
const MAX_TURNS = 60;

const readPlan = (value: unknown): RollingPlan | null => {
  if (!value || typeof value !== "object") return null;
  const { kind, start, turns } = value as Partial<Record<keyof RollingPlan, unknown>>;
  if (kind !== "weeks" && kind !== "days") return null;
  if (typeof start !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(start)) {
    return null;
  }
  if (!Array.isArray(turns) || turns.length < 2 || turns.length > MAX_TURNS) return null;
  const read = turns.flatMap((turn): RollingTurn[] =>
    typeof turn?.guardianId === "string" &&
    Number.isInteger(turn.days) &&
    turn.days >= 1 &&
    turn.days <= MAX_TURN_DAYS
      ? [{ guardianId: turn.guardianId, days: turn.days }]
      : [],
  );
  return read.length === turns.length ? { kind, start, turns: read } : null;
};

/** A saved rolling schedule, or null when there is none or it makes no sense. */
export function readRolling(value: unknown): SavedRolling | null {
  const plan = readPlan(value);
  if (!plan) return null;
  const { previous, nothingBefore } = value as { previous?: unknown; nothingBefore?: unknown };
  const before = readPlan(previous);
  return {
    ...plan,
    ...(before ? { previous: before } : {}),
    ...(nothingBefore === true ? { nothingBefore } : {}),
  };
}

/** Whether two are the same from now on, whatever came before them. */
export const sameRolling = (one: RollingPlan | null, other: RollingPlan | null) =>
  JSON.stringify(readPlan(one)) === JSON.stringify(readPlan(other));

export const plainRolling = (saved: SavedRolling | null): RollingPlan | null => readPlan(saved);
