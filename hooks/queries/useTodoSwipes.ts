import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const STORAGE_KEY = "doplan-todo-swipes";
const queryKey = ["todoSwipes"];
/** After this many swipes the way to the list is known, and the hint goes away. */
const LEARNED = 3;

/** Whether the swipe that brings in the to-do list still needs a hint on this phone. */
export function useTodoSwipeHint() {
  const { data } = useQuery({
    queryKey,
    queryFn: async () => Number(await AsyncStorage.getItem(STORAGE_KEY)) || 0,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
  return data !== undefined && data < LEARNED;
}

export function useCountTodoSwipe() {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const before = queryClient.getQueryData<number>(queryKey);
      if (before === undefined || before >= LEARNED) return;
      queryClient.setQueryData(queryKey, before + 1);
      await AsyncStorage.setItem(STORAGE_KEY, String(before + 1));
    },
  });
}
