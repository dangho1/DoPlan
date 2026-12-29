import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readHousehold, usesCustody, type Household } from "@/lib/household";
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

/** Saved with the account, so that it is the same on every phone. */
export function useSaveHousehold(onSaved?: (household: Household, isTold: boolean) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (household: Household) => {
      // The others see whether I use the schedule, and are asked when I stop.
      const { error: notTold } = await supabase.rpc("set_household", { p_household: household });
      if (notTold && !isNotInstalled(notTold)) throw notTold;
      // Whoever uses the schedule again no longer says no to it.
      const declined = usesCustody(household) ? await savedDeclined() : [];
      const { data, error } = await supabase.auth.updateUser({
        data: { household, ...(declined.length > 0 ? { schedule_declined: [] } : {}) },
      });
      if (error) throw error;
      return { user: data.user, isTold: !notTold };
    },
    onSuccess: ({ user, isTold }, household) => {
      onSaved?.(household, isTold);
      queryClient.setQueryData(["auth", "currentUser"], user);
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
