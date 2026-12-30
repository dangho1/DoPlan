import { useChildGuardians, type ChildGuardian } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { isEmptyCustodyPlan, type CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { scheduleDrafts } from "@/lib/copyChild";
import type { FamilyChild } from "@/lib/familySchedule";
import { householdProposalOf, sharedSince } from "@/lib/householdProposal";
import { withoutSchedule } from "@/lib/scheduleOffer";
import { firstSchedule } from "@/lib/scheduleTalk";

export type ScheduleChild = FamilyChild & {
  name: string;
  others: ChildGuardian[];
  /** The others, when none of them wants to see the schedule. */
  withoutSchedule: ChildGuardian[];
  /** Nothing is filled in, and nothing is on its way. */
  isMissing: boolean;
  /** The other parent has proposed something, which is answered first. */
  isTheirs: boolean;
  /** What they have sent that waits for an answer. */
  theirRequests: string[];
  /** They ask about how the children live. */
  asksHousehold: boolean;
  /** When somebody else got the child too, or null. */
  sharedAt: number | null;
};

/** The custody schedules of all my children, as one form needs them. Null until they are here. */
export function useFamilySchedule(userId: string | undefined): {
  children: ScheduleChild[] | null;
  talks: ScheduleTalk[];
} {
  const { data: children = [] } = useChildren(userId);
  const ids = children.map((child) => child.id);
  const { data: guardians } = useChildGuardians(ids);
  const { data: schedules } = useCustodySchedules(ids, !!userId);
  const { data: proposals } = useCustodyScheduleProposals(ids, userId);
  const talks = useScheduleTalks(userId);
  if (!userId || !guardians || !schedules || !proposals) return { children: null, talks };

  return {
    talks,
    children: children.flatMap((child) => {
      const adults = (guardians[child.id] ?? []).filter(({ isKid }) => !isKid);
      // A child who shares the family calendar does not decide on it.
      if (!adults.some((adult) => adult.userId === userId)) return [];
      const others = adults.filter((adult) => adult.userId !== userId);
      const adultIds = adults.map((adult) => adult.userId);
      const rows = scheduleDrafts(schedules.filter((row) => row.child_id === child.id), adultIds);
      const saved =
        (others.length === 1 ? firstSchedule(rows, userId, others[0].userId)?.drafts : null) ?? rows;
      const waiting = proposals.filter((proposal) => proposal.child_id === child.id);
      const mine = waiting.find((proposal) => proposal.requested_by === userId);
      const theirs = waiting.filter((proposal) => proposal.requested_by !== userId);
      const isTheirs =
        theirs.length > 0 ||
        talks.some((talk) => talk.children.some(({ id }) => id === child.id));
      return [
        {
          id: child.id,
          name: child.name.trim(),
          adults: adultIds,
          others,
          sharedAt: sharedSince(adults),
          withoutSchedule: withoutSchedule(guardians[child.id], userId),
          saved,
          pending: mine ? ((mine.proposed_schedules ?? {}) as unknown as CustodyDrafts) : null,
          isTheirs,
          theirRequests: theirs.map((proposal) => proposal.id),
          asksHousehold: theirs.some((proposal) => householdProposalOf(proposal) !== null),
          isMissing: isEmptyCustodyPlan(saved) && waiting.length === 0 && !isTheirs,
        },
      ];
    }),
  };
}
