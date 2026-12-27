import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readHousehold, usesCustody, type Household } from "@/lib/household";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** How the children live, and whether custody has anything to do with it. */
export function useHousehold() {
  const { data: user } = useCurrentUser();
  const household = readHousehold(user?.user_metadata?.household);
  return { household, hasCustody: usesCustody(household) };
}

/** Saved with the account, so that it is the same on every phone. */
export function useSaveHousehold(onSaved?: (household: Household) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (household: Household) => {
      const { data, error } = await supabase.auth.updateUser({ data: { household } });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved, household) => {
      onSaved?.(household);
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}
