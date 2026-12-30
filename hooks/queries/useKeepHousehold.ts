import { refreshSchedules } from "@/hooks/queries/saveFamilySchedule";
import { proposeSchedule } from "@/hooks/queries/useCopyToChild";
import { planToDrafts } from "@/lib/calendar/custodyPlan";
import type { HouseholdProposal } from "@/lib/householdProposal";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/**
 * The other parent has a schedule, but I stand by how I said that the children
 * live: they are asked about that instead, and what they proposed is declined.
 */
export function useKeepHousehold(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      household,
      childIds,
      requestIds,
    }: {
      household: HouseholdProposal;
      childIds: string[];
      /** What they have proposed, as it was shown. */
      requestIds: string[];
    }) => {
      const [links, theirs] = await Promise.all([
        supabase.from("user_children").select("*").in("child_id", childIds),
        supabase
          .from("custody_schedule_change_requests")
          .select("id")
          .in("child_id", childIds)
          .neq("requested_by", userId!)
          .eq("status", "pending"),
      ]);
      if (links.error) throw links.error;
      if (theirs.error) throw theirs.error;
      // Something newer is looked at first.
      if (theirs.data.some(({ id }) => !requestIds.includes(id))) throw new ScheduleChanged();

      const owners = Array.from({ length: 7 }, () => (household === "alone" ? userId! : null));
      for (const childId of childIds) {
        const adults = links.data
          .filter((link) => link.child_id === childId && link.role !== "child")
          .map((link) => link.user_id);
        await proposeSchedule(childId, userId!, planToDrafts({ kind: "weekdays", owners }, adults));
      }
      if (theirs.data.length === 0) return;
      const { error } = await supabase
        .from("custody_schedule_change_requests")
        .update({ status: "rejected", reviewed_at: new Date().toISOString() })
        .in("id", theirs.data.map(({ id }) => id))
        .eq("status", "pending");
      if (error) throw error;
    },
    onSettled: () => {
      refreshSchedules(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    },
  });
}
