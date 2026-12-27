import { useChildGuardians, type ChildGuardian } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { proposeSchedule, useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { sameDrafts, scheduleDrafts } from "@/lib/copyChild";
import { firstSchedule, isFirstSchedule, proposalKey } from "@/lib/scheduleTalk";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** One schedule to answer, for one child or several. */
export type ScheduleTalk = {
  key: string;
  other: ChildGuardian;
  me: ChildGuardian;
  proposal: CustodyDrafts;
  children: { id: string; name: string; saved: CustodyDrafts }[];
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
    const key = `${isFirst} ${!!theirs} ${proposalKey({ requested_by: other.userId, proposed_schedules: proposal })}`;
    const talk = talks.get(key) ?? {
      key,
      me,
      other,
      proposal,
      children: [],
      requestIds: [],
      isFirst,
      isAgreed: !!theirs && first?.by === userId && sameDrafts(first.drafts, proposal),
    };
    talk.children.push({
      id: child.id,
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
  // Not found: it was answered already.
  if (status !== "approved" && status !== "not_found") throw new Error(status);
};

const decline = async (id: string) => {
  const { error } = await supabase
    .from("custody_schedule_change_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");
  if (error) throw error;
};

export type ScheduleAnswer =
  | { answer: "yes" }
  | { answer: "no" }
  /** For each child, since what applied before may differ. */
  | { answer: "other"; proposalFor: (childId: string) => CustodyDrafts };

/** Answers for all the children in it. Tells whether the schedule applies now. */
export function useAnswerSchedule(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ talk, ...answer }: { talk: ScheduleTalk } & ScheduleAnswer) => {
      let isSent = answer.answer === "other";
      for (const { id } of talk.children) {
        const theirs = await pendingFrom(id, talk.other.userId);
        if (answer.answer === "other") {
          // First the new one, so that something is always waiting for an answer.
          await proposeSchedule(id, userId!, answer.proposalFor(id));
          for (const old of theirs) await decline(old.id);
          continue;
        }
        if (answer.answer === "no") {
          for (const old of theirs) await decline(old.id);
          continue;
        }
        const same = theirs.find((sent) =>
          sameDrafts(sent.proposed_schedules as unknown as CustodyDrafts, talk.proposal),
        );
        if (same) await approve(same.id);
        else if (talk.requestIds.length === 0) {
          // They never sent it, so my yes goes to them. Their app takes it as agreed.
          await proposeSchedule(id, userId!, talk.proposal);
          isSent = true;
        } else throw new Error("changed");
      }
      return isSent ? ("sent" as const) : ("done" as const);
    },
    onSettled: () => {
      for (const key of [
        "custodyScheduleProposals",
        "familyCalendar",
        "answeredRequests",
        "changes",
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
