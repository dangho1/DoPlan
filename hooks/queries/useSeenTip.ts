import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const storageKey = (tip: string, userId: string) => `doplan-tip-${tip}-${userId}`;
const seenKey = (tip: string, userId: string | undefined) => ["seenTip", tip, userId];

/** Whether an explanation has been put away on this phone. Undefined until that is known. */
export function useSeenTip(tip: string, userId: string | undefined) {
  return useQuery({
    queryKey: seenKey(tip, userId),
    queryFn: async () => (await AsyncStorage.getItem(storageKey(tip, userId!))) !== null,
    enabled: !!userId,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

export function useMarkTipSeen(tip: string, userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      queryClient.setQueryData(seenKey(tip, userId), true);
      await AsyncStorage.setItem(storageKey(tip, userId!), "1");
    },
  });
}
