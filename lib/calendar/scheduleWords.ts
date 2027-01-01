import { getCycleLength } from "./custodyRolling";
import { getDraftsRolling, isEmptyCustodyPlan, readSimplePlan, type CustodyDrafts } from "./custodyPlan";
import type { RollingTurn } from "./rollingPlan";
import { parseLocalDateInput } from "./utils";

/** What a schedule amounts to, to be said in a sentence or two. */
export type ScheduleWords =
  /** Every other week, with whose turn it is now, or first, and whose is next. */
  | { kind: "weeks"; first: { id: string; from: Date }; second: { id: string; from: Date } }
  /** Every other week by week number, which can give someone two in a row at New Year. */
  | { kind: "weekNumbers"; odd: string; even: string }
  | { kind: "turns"; from: Date; turns: RollingTurn[] }
  /** Runs of days in a row, 0 is Monday. */
  | { kind: "weekdays"; people: { id: string; runs: { from: number; to: number }[] }[] }
  | { kind: "always"; id: string }
  /** Times of their own, which only the calendar can show. */
  | { kind: "ownTimes" };

// Calendar days in UTC, so daylight saving cannot shift them.
const daysBetween = (from: Date, to: Date) =>
  (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
    Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
  86400000;
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export function getScheduleWords(drafts: CustodyDrafts, today: Date): ScheduleWords | null {
  if (isEmptyCustodyPlan(drafts)) return null;

  const rolling = getDraftsRolling(drafts);
  const start = rolling && parseLocalDateInput(rolling.start);
  if (rolling && start) {
    const { turns } = rolling;
    if (new Set(turns.map(({ guardianId }) => guardianId)).size === 1) {
      return { kind: "always", id: turns[0].guardianId };
    }
    if (turns.length === 2 && getCycleLength(rolling) === 14 && turns[0].days === 7) {
      const weeks = Math.max(0, Math.floor(daysBetween(start, today) / 7));
      const from = addDays(start, weeks * 7);
      return {
        kind: "weeks",
        first: { id: turns[weeks % 2].guardianId, from },
        second: { id: turns[(weeks + 1) % 2].guardianId, from: addDays(from, 7) },
      };
    }
    return { kind: "turns", from: start, turns };
  }

  const plan = readSimplePlan(drafts);
  if (!plan) return { kind: "ownTimes" };
  if (plan.kind === "alternating") return { kind: "weekNumbers", odd: plan.odd, even: plan.even };

  const ids = [...new Set(plan.owners.flatMap((id) => id ?? []))];
  if (ids.length === 1 && plan.owners.every(Boolean)) return { kind: "always", id: ids[0] };
  return {
    kind: "weekdays",
    people: ids.map((id) => {
      const runs: { from: number; to: number }[] = [];
      plan.owners.forEach((owner, day) => {
        if (owner !== id) return;
        const last = runs[runs.length - 1];
        if (last?.to === day - 1) last.to = day;
        else runs.push({ from: day, to: day });
      });
      return { id, runs };
    }),
  };
}
