import { OTHER_PREFIX } from "./custodyDay";
import type { RollingPlan } from "./rollingPlan";
import type { DayTimeRanges } from "./types";

type Schedule = { child_id: string; user_id: string; day_time_ranges?: DayTimeRanges };

/** Who is linked to which child. A child with an account of its own is a "child". */
export type FamilyLink = { child_id: string; user_id: string; role?: string | null };

/**
 * A schedule filled in before the other parent joined says "the other parent".
 * Once they have, it is them, under their name, wherever the schedule is read.
 * With more than two guardians nobody can tell which one it is about.
 */
export function withJoinedParents<T extends Schedule>(
  schedules: readonly T[],
  links: readonly FamilyLink[],
): (T & { filledInAlone?: true })[] {
  return schedules.map((schedule) => {
    const rolling = schedule.day_time_ranges?.rolling;
    if (!rolling) return schedule;
    const guardians = [
      ...new Set(
        links
          .filter((link) => link.child_id === schedule.child_id && link.role !== "child")
          .map((link) => link.user_id),
      ),
    ];
    const other = guardians.find((id) => id !== schedule.user_id);
    if (guardians.length !== 2 || !guardians.includes(schedule.user_id) || !other) return schedule;

    const known = (turns: RollingPlan["turns"]) =>
      turns.map((turn) =>
        turn.guardianId.startsWith(OTHER_PREFIX) ? { ...turn, guardianId: other } : turn,
      );
    const { previous } = rolling;
    const hasStandIn = rolling.turns.some((turn) => turn.guardianId.startsWith(OTHER_PREFIX));
    return {
      ...schedule,
      day_time_ranges: {
        ...schedule.day_time_ranges,
        rolling: {
          ...rolling,
          turns: known(rolling.turns),
          ...(previous ? { previous: { ...previous, turns: known(previous.turns) } } : {}),
        },
      },
      ...(hasStandIn ? { filledInAlone: true as const } : {}),
    };
  });
}
