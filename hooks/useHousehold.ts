import { useMyChildInvites } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readHousehold, usesCustody, type Household } from "@/lib/household";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";

/** How the children live, and whether custody has anything to do with it. */
export function useHousehold() {
  const { data: user } = useCurrentUser();
  const household = readHousehold(user?.user_metadata?.household);
  return { household, hasCustody: usesCustody(household) };
}

/**
 * Saved with the account, so that it is the same on every phone. Whoever has
 * children to add comes straight to adding them.
 */
export function useSaveHousehold() {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const { data: children } = useChildren(user?.id);
  // Children somebody has invited you to are not to be added once more.
  const { data: invites = [] } = useMyChildInvites();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (household: Household) => {
      const { data, error } = await supabase.auth.updateUser({ data: { household } });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved, household) => {
      if (household !== "none" && children?.length === 0 && invites.length === 0) {
        router.push("/start");
      }
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}
