import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readHousehold, usesCustody, type Household } from "@/lib/household";
import { asksWith, householdProposalOf } from "@/lib/householdProposal";
import { readDeclined } from "@/lib/scheduleOffer";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** How the children live, and whether custody has anything to do with it. */
export function useHousehold() {
  const { data: user } = useCurrentUser();
  const household = readHousehold(user?.user_metadata?.household);
  return { household, hasCustody: usesCustody(household) };
}

const savedDeclined = async () =>
  readDeclined(
    (await supabase.auth.getSession()).data.session?.user.user_metadata?.schedule_declined,
  );

/** What I asked the other parent about the last choice is no longer a question after another one. */
const withdrawOld = async (next: Household) => {
  const me = (await supabase.auth.getSession()).data.session?.user;
  const before = readHousehold(me?.user_metadata?.household);
  if (!me || !asksWith(before) || before === next) return;
  const { data, error } = await supabase
    .from("custody_schedule_change_requests")
    .select("id, requested_by, proposed_schedules")
    .eq("requested_by", me.id)
    .eq("status", "pending");
  if (error) throw error;
  const old = data.filter((row) => householdProposalOf(row) === before).map((row) => row.id);
  if (old.length === 0) return;
  const { error: notWithdrawn } = await supabase
    .from("custody_schedule_change_requests")
    .delete()
    .in("id", old);
  if (notWithdrawn) throw notWithdrawn;
};

/** The others see whether I use the schedule. */
const tellOthers = async (household: Household) => {
  const me = (await supabase.auth.getSession()).data.session?.user;
  if (!me) return;
  const { data, error } = await supabase
    .from("user_children")
    .select("child_id")
    .eq("user_id", me.id);
  if (error) throw error;
  if (data.length === 0) return;
  const { error: notTold } = await supabase.rpc("set_without_schedule", {
    p_children: data.map((link) => link.child_id),
    p_without: asksWith(household),
  });
  if (notTold && !isNotInstalled(notTold)) throw notTold;
};

/** Saved with the account, so that it is the same on every phone. */
export function useSaveHousehold(onSaved?: (household: Household) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (household: Household) => {
      await withdrawOld(household);
      await tellOthers(household);
      // Whoever uses the schedule again no longer says no to it.
      const declined = usesCustody(household) ? await savedDeclined() : [];
      const { data, error } = await supabase.auth.updateUser({
        data: { household, ...(declined.length > 0 ? { schedule_declined: [] } : {}) },
      });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved, household) => {
      onSaved?.(household);
      queryClient.setQueryData(["auth", "currentUser"], saved);
      void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
      void queryClient.invalidateQueries({ queryKey: ["childGuardians"] });
    },
  });
}

/** No to seeing the schedule the other parent uses for these children. */
export function useDeclineSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (childIds: string[]) => {
      // Lets the other parent see that I do not use it.
      const { error: notTold } = await supabase.rpc("set_without_schedule", {
        p_children: childIds,
        p_without: true,
      });
      if (notTold && !isNotInstalled(notTold)) throw notTold;
      const { data, error } = await supabase.auth.updateUser({
        data: { schedule_declined: [...new Set([...(await savedDeclined()), ...childIds])] },
      });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}
