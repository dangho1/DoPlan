import { OTHER_PREFIX } from "./calendar/custodyDay";
import {
  getDraftsRolling,
  readSimplePlan,
  rollingToDrafts,
  withHandover,
  type CustodyDrafts,
} from "./calendar/custodyPlan";
import type { HandoverRule } from "./calendar/handover";
import type { RollingPlan, SavedRolling } from "./calendar/rollingPlan";
import type { CustodyDraft } from "./calendar/types";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const ME = "me";

/** Stands in for the other parent in a schedule until they have joined. */
export const otherParentId = (name: string) => `${OTHER_PREFIX}${name}`;

/** What is filled in, before it is saved. */
export type ChosenSchedule = {
  drafts: CustodyDrafts;
  rolling: RollingPlan | null;
  handover: HandoverRule;
};

/**
 * What is saved while you are the only guardian: your own days, or the turns
 * with the stand-in in them. Null until there is something to save.
 */
export function mySchedule(
  chosen: ChosenSchedule,
  userId: string,
  today: string,
): CustodyDraft | null {
  const drafts = chosen.rolling
    ? rollingToDrafts(chosen.rolling, [userId], {}, null, today)
    : chosen.drafts;
  const mine = withHandover(drafts, chosen.handover)[userId];
  return mine && mine.days.length > 0 ? mine : null;
}

/** The turns with the one who has joined in place of the stand-in. */
export function withOtherParent<T extends SavedRolling | null>(
  rolling: T,
  otherId: string | undefined,
): T {
  if (!rolling || !otherId) return rolling;
  const known = (turns: RollingPlan["turns"]) =>
    turns.map((turn) =>
      turn.guardianId.startsWith(OTHER_PREFIX) ? { ...turn, guardianId: otherId } : turn,
    );
  const { previous } = rolling;
  return {
    ...rolling,
    turns: known(rolling.turns),
    ...(previous ? { previous: { ...previous, turns: known(previous.turns) } } : {}),
  };
}

/**
 * The schedule with the other parent in it, to propose to them, or null when
 * they are in it already or it is not plain to see which time is theirs.
 */
export function withTheRest(
  drafts: CustodyDrafts,
  userId: string,
  otherId: string,
): CustodyDrafts | null {
  const mine = drafts[userId];
  if (!mine?.days.length || drafts[otherId]?.days.length) return null;
  const rolling = getDraftsRolling({ [userId]: mine });
  if (rolling) {
    if (!rolling.turns.some((turn) => turn.guardianId.startsWith(OTHER_PREFIX))) return null;
    return {
      ...drafts,
      [userId]: {
        ...mine,
        dayTimeRanges: { ...mine.dayTimeRanges, rolling: withOtherParent(rolling, otherId) },
      },
    };
  }
  const rest = restOfTheTime(mine);
  return rest ? { ...drafts, [otherId]: rest } : null;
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

/** Adds a name unless it is empty or, whatever the capitals, already there. */
export function addName(names: readonly string[], typed: string): string[] | "duplicate" {
  const name = typed.trim().replace(/\s+/g, " ");
  if (!name) return [...names];
  return names.some((item) => item.toLowerCase() === name.toLowerCase())
    ? "duplicate"
    : [...names, name];
}
