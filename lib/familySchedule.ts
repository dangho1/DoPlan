import { OTHER_PREFIX } from "./calendar/custodyDay";
import {
  getDraftsRolling,
  isEmptyCustodyPlan,
  planToDrafts,
  readSimplePlan,
  type CustodyDrafts,
} from "./calendar/custodyPlan";
import type { CustodyDraft } from "./calendar/types";
import { sameDrafts } from "./copyChild";
import { fromChosen, toChosen } from "./scheduleTalk";
import type { ChosenSchedule } from "./startGuide";

/** One custody schedule filled in for several children, whoever shares them. */

export type FamilyChild = {
  id: string;
  /** Everyone who shares the child, the signed-in user included. */
  adults: string[];
  /** What applies now. */
  saved: CustodyDrafts;
  /** What I have proposed and nobody has answered. */
  pending: CustodyDrafts | null;
};

const NO_DAYS: CustodyDraft = { days: [], dayTimeRanges: {}, weekPattern: "all" };

const othersOf = (child: FamilyChild, userId: string) =>
  child.adults.filter((id) => id !== userId);

/**
 * Who the form is about. With at most one other parent for each child it is "me
 * and the other parent", also when that is not the same person for all of them.
 */
export function familyPeople(
  children: readonly FamilyChild[],
  userId: string,
  standIn: string,
): string[] {
  const others = [...new Set(children.flatMap((child) => othersOf(child, userId)))];
  if (children.some((child) => othersOf(child, userId).length > 1)) return [userId, ...others];
  return [userId, others.length === 1 ? others[0] : standIn];
}

const withIds = (chosen: ChosenSchedule, idOf: (id: string) => string): ChosenSchedule => ({
  ...chosen,
  drafts: Object.fromEntries(
    Object.entries(chosen.drafts).map(([id, draft]) => [idOf(id), draft]),
  ),
  rolling: chosen.rolling && {
    ...chosen.rolling,
    turns: chosen.rolling.turns.map((turn) => ({ ...turn, guardianId: idOf(turn.guardianId) })),
  },
});

/** What is in the form with this child's own parents, or null when somebody in it is not one. */
export function forChild(
  chosen: ChosenSchedule,
  child: FamilyChild,
  userId: string,
  standIn: string,
): ChosenSchedule | null {
  const drafts = Object.fromEntries(
    Object.entries(chosen.drafts).filter(([, draft]) => draft.days.length > 0),
  );
  const used = chosen.rolling
    ? chosen.rolling.turns.map((turn) => turn.guardianId)
    : Object.keys(drafts);
  const strangers = new Set(used.filter((id) => !child.adults.includes(id)));
  const others = othersOf(child, userId);
  if (strangers.size > 0) {
    const usedOthers = new Set(used.filter((id) => id !== userId));
    // "The other parent" can only be one person.
    if (others.length > 1 || usedOthers.size > 1) return null;
  }
  return withIds({ ...chosen, drafts }, (id) =>
    strangers.has(id) ? (others[0] ?? standIn) : id,
  );
}

/** A child's schedule with the people of the form in it. */
export function forForm(
  chosen: ChosenSchedule,
  child: FamilyChild,
  userId: string,
  people: readonly string[],
): ChosenSchedule {
  if (people.length !== 2) return chosen;
  const [other] = othersOf(child, userId);
  return withIds(chosen, (id) =>
    id === other || id.startsWith(OTHER_PREFIX) ? people[1] : id,
  );
}

/** What the form opens with for a child: my latest proposal, or what applies now. */
export const chosenNow = (child: FamilyChild) => toChosen(child.pending ?? child.saved);

/**
 * The form as it is saved for a child: everyone's days as a proposal, or only
 * my own while nobody shares the child. Null when it can't be used for the child.
 */
export function draftsFor(
  chosen: ChosenSchedule,
  child: FamilyChild,
  userId: string,
  standIn: string,
  today: string,
): CustodyDrafts | null {
  const own = forChild(chosen, child, userId, standIn);
  if (!own) return null;
  const drafts = fromChosen(
    {
      ...own,
      drafts: Object.fromEntries(child.adults.map((id) => [id, own.drafts[id] ?? NO_DAYS])),
    },
    child.saved,
    child.adults,
    today,
  );
  return isEmptyCustodyPlan(drafts) ? null : drafts;
}

/** Whether saving the form would change anything for the child. */
export function isNewFor(
  drafts: CustodyDrafts,
  child: FamilyChild,
  userId: string,
  standIn: string,
  today: string,
): boolean {
  const now = draftsFor(chosenNow(child), child, userId, standIn, today);
  return !now || !sameDrafts(now, drafts);
}

/**
 * What somebody who has the children on their own can ask for: every day with
 * them. Not for a child nobody shares, one it already says so for, or one the
 * other parent has proposed something for, as that is answered first.
 */
export function everyDayWithMe<T extends FamilyChild & { isTheirs: boolean }>(
  children: readonly T[],
  userId: string,
): { child: T; drafts: CustodyDrafts }[] {
  return children.flatMap((child) => {
    if (child.adults.length < 2 || child.isTheirs) return [];
    const now = child.pending ?? child.saved;
    const plan = getDraftsRolling(now) ? null : readSimplePlan(now);
    if (plan?.kind === "weekdays" && plan.owners.every((owner) => owner === userId)) return [];
    const owners = Array.from({ length: 7 }, () => userId);
    return [{ child, drafts: planToDrafts({ kind: "weekdays", owners }, child.adults) }];
  });
}

/** Whether all of them have the same schedule, or none at all. */
export function haveSameSchedule(
  children: readonly FamilyChild[],
  userId: string,
  standIn: string,
  today: string,
): boolean {
  const [first, ...rest] = children;
  if (!first) return true;
  const people = familyPeople(children, userId, standIn);
  const start = forForm(chosenNow(first), first, userId, people);
  const isEmpty = (child: FamilyChild) => isEmptyCustodyPlan(child.pending ?? child.saved);
  if (children.some(isEmpty)) return children.every(isEmpty);
  return rest.every((child) => {
    const drafts = draftsFor(start, child, userId, standIn, today);
    return !!drafts && !isNewFor(drafts, child, userId, standIn, today);
  });
}
