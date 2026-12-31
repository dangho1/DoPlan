import { useChildGuardians, type ChildGuardian } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { proposeSchedule, useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { followSchedule } from "@/hooks/useHousehold";
import { allOf } from "@/lib/allOf";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { scheduleDrafts } from "@/lib/copyChild";
import { readHouseholdProposal } from "@/lib/householdProposal";
import { checkScheduleRequest, firstSchedule, isFirstSchedule, scheduleGroup, ScheduleChanged } from "@/lib/scheduleTalk";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** One schedule to answer, for one child or several. */
export type ScheduleTalk = {
  key: string;
  other: ChildGuardian;
  me: ChildGuardian;
  proposal: CustodyDrafts;
  children: { id: string; requestId?: string; name: string; saved: CustodyDrafts }[];
  /** The proposals that were sent. None when the other parent only filled in their start guide. */
  requestIds: string[];
  /** Nothing has been agreed on before. */
  isFirst: boolean;
  /** The other parent said yes to exactly what I had filled in. */
  isAgreed: boolean;
};

/** The schedules the other parent has proposed and I have not answered. */
export function useScheduleTalks(userId: string | undefined): ScheduleTalk[] {
  const { data: children = [] } = useChildren(userId);
  const ids = children.map((child) => child.id);
  const { data: guardians } = useChildGuardians(ids);
  const { data: schedules } = useCustodySchedules(ids, !!userId);
  const { data: proposals } = useCustodyScheduleProposals(ids, userId);
  if (!userId || !guardians || !schedules || !proposals) return [];

  const talks = new Map<string, ScheduleTalk>();
  for (const child of children) {
    const both = (guardians[child.id] ?? []).filter(({ isKid }) => !isKid);
    const me = both.find((guardian) => guardian.userId === userId);
    const other = both.find((guardian) => guardian.userId !== userId);
    if (both.length !== 2 || !me || !other) continue;

    const saved = scheduleDrafts(
      schedules.filter((row) => row.child_id === child.id),
      both.map((guardian) => guardian.userId),
    );
    const first = firstSchedule(saved, userId, other.userId);
    const pending = proposals.filter((proposal) => proposal.child_id === child.id);
    const theirs = pending.find((proposal) => proposal.requested_by === other.userId);
    // Mine is with them, or there is nothing from them.
    if (!theirs && (pending.length > 0 || first?.by !== other.userId)) continue;

    const proposal = theirs
      ? ((theirs.proposed_schedules ?? {}) as unknown as CustodyDrafts)
      : first!.drafts;
    const isFirst = isFirstSchedule(saved, userId, other.userId);
    const { key, isAgreed } = scheduleGroup(first, userId, other.userId, proposal, isFirst, !!theirs);
    const talk = talks.get(key) ?? {
      key,
      me,
      other,
      proposal,
      children: [],
      requestIds: [],
      isFirst,
      isAgreed,
    };
    talk.children.push({
      id: child.id,
      requestId: theirs?.id,
      name: child.name.trim(),
      // With names in it, also for what applied before the new one starts.
      saved: first?.drafts ?? saved,
    });
    if (theirs) talk.requestIds.push(theirs.id);
    talks.set(key, talk);
  }
  return [...talks.values()];
}

const pendingFrom = async (childId: string, senderId: string) => {
  const { data, error } = await supabase
    .from("custody_schedule_change_requests")
    .select("id, proposed_schedules")
    .eq("child_id", childId)
    .eq("requested_by", senderId)
    .eq("status", "pending");
  if (error) throw error;
  return data ?? [];
};

const approve = async (id: string) => {
  const { data, error } = await supabase.rpc("approve_custody_schedule_change_request", {
    p_request: id,
  });
  if (error) throw error;
  const { status } = (data ?? {}) as { status?: string };
  if (status === "not_found") throw new ScheduleChanged();
  if (status !== "approved") throw new Error(status);
};

const decline = async (id: string) => {
  const { data, error } = await supabase
    .from("custody_schedule_change_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ScheduleChanged();
};

export type ScheduleAnswer =
  | { answer: "yes" }
  | { answer: "no" }
  /** For each child, since what applied before may differ. */
  | { answer: "other"; proposalFor: (childId: string) => CustodyDrafts };

/** The other parent keeps the child, and everything about it. */
const leave = async (childId: string, userId: string) => {
  const { data, error } = await supabase
    .from("user_children")
    .delete()
    .eq("child_id", childId)
    .eq("user_id", userId)
    .select("child_id");
  if (error || data.length === 0) throw new Error("not-left");
};

/** Answers for all the children in it. Tells whether the schedule applies now. */
export function useAnswerSchedule(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      talk,
      alsoAbout = [],
      ...answer
    }: {
      talk: ScheduleTalk;
      /** Children I was let in to with the same answer. */
      alsoAbout?: readonly string[];
    } & ScheduleAnswer) => {
      // Check the whole group before changing any child. Every write below
      // targets the request shown in the sheet, even if a replacement arrives.
      await Promise.all(
        talk.children.map(async ({ id, requestId }) => {
          const pending = await pendingFrom(id, talk.other.userId);
          checkScheduleRequest(requestId, talk.proposal, pending);
        }),
      );
      let isSent = answer.answer === "other";
      await allOf(talk.children.map(async ({ id, requestId }) => {
        if (answer.answer === "other") {
          await proposeSchedule(id, userId!, answer.proposalFor(id));
        }
        if (answer.answer !== "yes") {
          if (requestId) await decline(requestId);
        } else if (requestId) {
          await approve(requestId);
        } else {
          // A yes to a start guide suggestion goes back to the other parent.
          await proposeSchedule(id, userId!, talk.proposal);
          isSent = true;
        }
      }));
      if (
        answer.answer === "yes" &&
        readHouseholdProposal(talk.proposal, talk.other.userId) === "leave"
      ) {
        await allOf(talk.children.map(({ id }) => leave(id, userId!)));
      } else if (answer.answer === "yes") {
        await followSchedule(
          queryClient,
          { drafts: talk.proposal, requestedBy: talk.other.userId },
          [...talk.children.map(({ id }) => id), ...alsoAbout],
        );
      }
      return isSent ? ("sent" as const) : ("done" as const);
    },
    onSettled: () => {
      for (const key of [
        "custodyScheduleProposals",
        "familyCalendar",
        "answeredRequests",
        "changes",
        "children",
        "childGuardians",
        "myRoles",
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
