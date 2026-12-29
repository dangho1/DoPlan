import { useChildGuardians, type ChildGuardian } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { proposeSchedule, useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { isEmptyCustodyPlan, type CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { sameGuardians, scheduleDrafts } from "@/lib/copyChild";
import type { FamilyChild } from "@/lib/familySchedule";
import { withoutSchedule } from "@/lib/scheduleOffer";
import { firstSchedule, ScheduleChanged } from "@/lib/scheduleTalk";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export type ScheduleChild = FamilyChild & {
  name: string;
  others: ChildGuardian[];
  /** The others, when none of them wants to see the schedule. */
  withoutSchedule: ChildGuardian[];
  /** Nothing is filled in, and nothing is on its way. */
  isMissing: boolean;
  /** The other parent has proposed something, which is answered first. */
  isTheirs: boolean;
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
      const isTheirs =
        waiting.some((proposal) => proposal.requested_by !== userId) ||
        talks.some((talk) => talk.children.some(({ id }) => id === child.id));
      return [
        {
          id: child.id,
          name: child.name.trim(),
          adults: adultIds,
          others,
          withoutSchedule: withoutSchedule(guardians[child.id], userId),
          saved,
          pending: mine ? ((mine.proposed_schedules ?? {}) as unknown as CustodyDrafts) : null,
          isTheirs,
          isMissing: isEmptyCustodyPlan(saved) && waiting.length === 0 && !isTheirs,
        },
      ];
    }),
  };
}

/**
 * Saves the schedule of each child. Where somebody shares the child it is a
 * proposal to them. Tells which of the children are waiting for an answer.
 */
export function useSaveFamilySchedule(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      items,
      color,
    }: {
      items: { child: FamilyChild; drafts: CustodyDrafts }[];
      color: string;
    }): Promise<string[]> => {
      const ids = items.map(({ child }) => child.id);
      // Asked again here: somebody may have joined, left or proposed something since.
      const [links, theirs] = await Promise.all([
        supabase.from("user_children").select("*").in("child_id", ids),
        supabase
          .from("custody_schedule_change_requests")
          .select("id")
          .in("child_id", ids)
          .neq("requested_by", userId!)
          .eq("status", "pending"),
      ]);
      if (links.error) throw links.error;
      if (theirs.error) throw theirs.error;
      const isSame = items.every(({ child }) =>
        sameGuardians(
          child.adults,
          links.data
            .filter((link) => link.child_id === child.id && link.role !== "child")
            .map((link) => link.user_id),
        ),
      );
      if (!isSame || theirs.data.length > 0) throw new ScheduleChanged();

      const alone = items.filter(({ child }) => child.adults.length === 1);
      const shared = items.filter(({ child }) => child.adults.length > 1);
      if (alone.length > 0) {
        const { error } = await supabase.from("custody_schedules").upsert(
          alone.map(({ child, drafts }) => ({
            child_id: child.id,
            user_id: userId!,
            color,
            days_of_week: drafts[userId!].days,
            day_time_ranges: drafts[userId!].dayTimeRanges as any,
            week_pattern: drafts[userId!].weekPattern,
          })),
          { onConflict: "user_id,child_id" },
        );
        if (error) throw error;
      }
      if (shared.length === 0) return [];
      for (const { child, drafts } of shared) await proposeSchedule(child.id, userId!, drafts);

      // It already applies when nobody else wants to approve it.
      const { data, error } = await supabase
        .from("custody_schedule_change_requests")
        .select("child_id")
        .in("child_id", shared.map(({ child }) => child.id))
        .eq("requested_by", userId!)
        .eq("status", "pending");
      if (error) throw error;
      return data.map((row) => row.child_id);
    },
    onSettled: () => {
      for (const key of ["familyCalendar", "custodyScheduleProposals", "childGuardians", "changes"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
