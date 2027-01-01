import {
  getDraftsHandover,
  getDraftsRolling,
  isEmptyCustodyPlan,
  rollingToDrafts,
  withHandover,
  type CustodyDrafts,
} from "./calendar/custodyPlan";
import { sameDrafts } from "./copyChild";
import { DEFAULT_HANDOVER } from "./calendar/handover";
import { plainRolling } from "./calendar/rollingPlan";
import { readHouseholdProposal } from "./householdProposal";
import { withTheRest, type ChosenSchedule } from "./startGuide";

/**
 * Two parents agreeing on a schedule: one of them proposes, and the other says
 * yes or proposes something else, until they agree.
 */

/** Only the days, without what is chosen next to them. */
const onlyDays = (drafts: CustodyDrafts): CustodyDrafts =>
  Object.fromEntries(
    Object.entries(drafts).map(([id, draft]) => {
      const { handover: _handover, rolling: _rolling, ...days } = draft.dayTimeRanges;
      return [id, { ...draft, dayTimeRanges: days }];
    }),
  );

/** A proposal as the form shows it, to change it. */
export const toChosen = (drafts: CustodyDrafts): ChosenSchedule => ({
  drafts: onlyDays(drafts),
  rolling: plainRolling(getDraftsRolling(drafts)),
  handover: getDraftsHandover(drafts) ?? DEFAULT_HANDOVER,
});

/** What is in the form as a proposal. `saved` is the schedule until then. */
export const fromChosen = (
  chosen: ChosenSchedule,
  saved: CustodyDrafts,
  guardianIds: readonly string[],
  today: string,
): CustodyDrafts =>
  withHandover(
    chosen.rolling
      ? rollingToDrafts(chosen.rolling, guardianIds, onlyDays(saved), getDraftsRolling(saved), today)
      : chosen.drafts,
    chosen.handover,
  );

/**
 * What one parent filled in before the other joined, with the other in it.
 * Null once both are in the schedule, or when there is none.
 */
export function firstSchedule(
  saved: CustodyDrafts,
  userId: string,
  otherId: string,
): { by: string; drafts: CustodyDrafts } | null {
  for (const [by, other] of [
    [userId, otherId],
    [otherId, userId],
  ]) {
    const drafts = withTheRest(saved, by, other);
    if (drafts) return { by, drafts };
  }
  return null;
}

/** They have never agreed on one, so there is nothing to keep by saying no. */
export const isFirstSchedule = (saved: CustodyDrafts, userId: string, otherId: string) =>
  isEmptyCustodyPlan(saved) || firstSchedule(saved, userId, otherId) !== null;

/** The same schedule from the same person, for several children, is one question. */
export const proposalKey = (proposal: { requested_by: string | null; proposed_schedules: unknown }) =>
  `${proposal.requested_by} ${JSON.stringify(proposal.proposed_schedules)}`;

/** Only group children whose proposals need the same kind of response. */
export function scheduleGroup(
  first: ReturnType<typeof firstSchedule>,
  userId: string,
  otherId: string,
  proposal: CustodyDrafts,
  isFirst: boolean,
  sent: boolean,
) {
  // Leaving a child is never answered on its own.
  const isAgreed =
    sent &&
    first?.by === userId &&
    readHouseholdProposal(proposal, otherId) !== "leave" &&
    sameDrafts(first.drafts, proposal);
  const key = proposalKey({ requested_by: otherId, proposed_schedules: proposal });
  return { isAgreed, key: `${isFirst} ${sent} ${isAgreed} ${key}` };
}

export class ScheduleChanged extends Error {}

/** A missing request ID means the suggestion came from the start guide. */
export function checkScheduleRequest(
  requestId: string | undefined,
  proposal: CustodyDrafts,
  pending: readonly { id: string; proposed_schedules: unknown }[],
) {
  if (!requestId && pending.length === 0) return;
  const [current] = pending;
  if (
    pending.length !== 1 ||
    current.id !== requestId ||
    !sameDrafts(current.proposed_schedules as CustodyDrafts, proposal)
  ) {
    throw new ScheduleChanged();
  }
}
