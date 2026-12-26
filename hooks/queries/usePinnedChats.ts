import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const storageKey = (userId: string) => `doplan-pinned-chats-${userId}`;
const pinnedKey = (userId: string | undefined) => ["pinnedChats", userId];

const readPinned = async (userId: string): Promise<string[]> => {
  const stored = await AsyncStorage.getItem(storageKey(userId));
  return stored ? JSON.parse(stored) : [];
};

/** The chats this person keeps at the top of the list. Nobody else sees it, and it stays on this phone. */
export function usePinnedChats(userId: string | undefined) {
  return useQuery({
    queryKey: pinnedKey(userId),
    queryFn: () => readPinned(userId!),
    enabled: !!userId,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

export function useSetChatPinned(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async ({ conversationId, pinned }: { conversationId: string; pinned: boolean }) => {
      const before =
        queryClient.getQueryData<string[]>(pinnedKey(userId)) ?? (await readPinned(userId!));
      const others = before.filter((id) => id !== conversationId);
      const next = pinned ? [...others, conversationId] : others;
      queryClient.setQueryData(pinnedKey(userId), next);
      await AsyncStorage.setItem(storageKey(userId!), JSON.stringify(next));
    },
  });
}
