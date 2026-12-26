import { addRecent } from "@/lib/chat/chatSearch";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const storageKey = (userId: string) => `doplan-chat-searches-${userId}`;
const recentKey = (userId: string | undefined) => ["chatSearches", userId];

const readRecent = async (userId: string): Promise<string[]> => {
  const stored = await AsyncStorage.getItem(storageKey(userId));
  return stored ? JSON.parse(stored) : [];
};

/** The chats and people opened from the search, by id. They stay on this phone. */
export function useRecentSearches(userId: string | undefined) {
  return useQuery({
    queryKey: recentKey(userId),
    queryFn: () => readRecent(userId!),
    enabled: !!userId,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

/** Remembers one, or with null forgets them all. */
export function useRememberSearch(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async (id: string | null) => {
      const before = queryClient.getQueryData<string[]>(recentKey(userId)) ?? (await readRecent(userId!));
      const next = id === null ? [] : addRecent(before, id);
      queryClient.setQueryData(recentKey(userId), next);
      await AsyncStorage.setItem(storageKey(userId!), JSON.stringify(next));
    },
  });
}
