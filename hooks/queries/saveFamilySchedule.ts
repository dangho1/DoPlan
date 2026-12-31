import { proposeSchedule } from "@/hooks/queries/useCopyToChild";
import { allOf } from "@/lib/allOf";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { sameGuardians } from "@/lib/copyChild";
import type { FamilyChild } from "@/lib/familySchedule";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { supabase } from "@/lib/supabase";
import type { QueryClient } from "@tanstack/react-query";

type ToSave = {
  items: { child: FamilyChild; drafts: CustodyDrafts }[];
  color: string;
  /** What the other parent has proposed, as it was shown, that this says no to. */
  declines?: readonly string[];
};

/** No to what the other parent has proposed. */
export async function declineProposals(ids: readonly string[]) {
  if (ids.length === 0) return;
  const { error } = await supabase
    .from("custody_schedule_change_requests")
    .update({ status: "rejected", reviewed_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "pending");
  if (error) throw error;
}

/**
 * Saves the schedule of each child. Where somebody shares the child it is a
 * proposal to them. Tells which of the children are waiting for an answer.
 */
export async function saveFamilySchedule(
  userId: string,
  { items, color, declines = [] }: ToSave,
): Promise<string[]> {
  const ids = items.map(({ child }) => child.id);
  // Asked again here: somebody may have joined, left or proposed something since.
  const [links, theirs] = await Promise.all([
    supabase.from("user_children").select("*").in("child_id", ids),
    supabase
      .from("custody_schedule_change_requests")
      .select("id")
      .in("child_id", ids)
      .neq("requested_by", userId)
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
  // Something newer from them is looked at first.
  if (!isSame || theirs.data.some(({ id }) => !declines.includes(id))) throw new ScheduleChanged();

  const alone = items.filter(({ child }) => child.adults.length === 1);
  const shared = items.filter(({ child }) => child.adults.length > 1);
  if (alone.length > 0) {
    const { error } = await supabase.from("custody_schedules").upsert(
      alone.map(({ child, drafts }) => ({
        child_id: child.id,
        user_id: userId,
        color,
        days_of_week: drafts[userId].days,
        day_time_ranges: drafts[userId].dayTimeRanges as any,
        week_pattern: drafts[userId].weekPattern,
      })),
      { onConflict: "user_id,child_id" },
    );
    if (error) throw error;
  }
  if (shared.length === 0) return [];
  await allOf(shared.map(({ child, drafts }) => proposeSchedule(child.id, userId, drafts)));
  await declineProposals(theirs.data.map(({ id }) => id));

  // It already applies when nobody else wants to approve it.
  const { data, error } = await supabase
    .from("custody_schedule_change_requests")
    .select("child_id")
    .in("child_id", shared.map(({ child }) => child.id))
    .eq("requested_by", userId)
    .eq("status", "pending");
  if (error) throw error;
  return data.map((row) => row.child_id);
}

export const refreshSchedules = (queryClient: QueryClient) => {
  for (const key of ["familyCalendar", "custodyScheduleProposals", "childGuardians", "changes"]) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
};
