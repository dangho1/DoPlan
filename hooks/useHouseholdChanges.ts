import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useHousehold } from "@/hooks/useHousehold";
import { getHouseholdChanges } from "@/lib/householdChange";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** Who has stopped using the custody schedule and asks me, and whom I have asked. */
export function useHouseholdChanges(userId: string | undefined) {
  const { hasCustody } = useHousehold();
  const { data: children = [] } = useChildren(userId);
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const { toAnswer, mine } = getHouseholdChanges(userId ?? "", children, guardians);
  // Whoever does not see the schedule either has nothing to say yes to.
  return { toAnswer: hasCustody ? toAnswer : [], mine: hasCustody ? [] : mine };
}

/** No: I go on using the schedule. A yes is to choose the same as they did. */
export function useDeclineHousehold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (childIds: string[]) => {
      const { error } = await supabase.rpc("decline_household", { p_children: childIds });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["childGuardians"] }),
  });
}
