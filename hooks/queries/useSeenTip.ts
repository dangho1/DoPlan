import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { User } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** The guide at the first sign-in, and the explanation on each page. */
export type Tip =
  | "guide"
  | "home"
  | "calendar"
  | "messages"
  | "chat"
  | "profile"
  | "expenses"
  | "familyExpenses"
  | "todos"
  | "inbox"
  | "connect"
  | "first"
  | "custody"
  | "calm"
  | "handover";

const storageKey = (tip: Tip, userId: string) => `doplan-tip-${tip}-${userId}`;
const seenKey = (tip: Tip, userId: string | undefined) => ["seenTip", tip, userId];

/** What the account remembers, so that a new phone does not explain it all again. */
export const tipsInAccount = (user: User | null | undefined): string[] => {
  const tips: unknown = user?.user_metadata?.tips_seen;
  return Array.isArray(tips) ? tips.filter((tip) => typeof tip === "string") : [];
};

const savedUser = async () => (await supabase.auth.getSession()).data.session?.user;

/** Whether an explanation has been put away. Undefined until that is known. */
export function useSeenTip(tip: Tip, userId: string | undefined) {
  return useQuery({
    queryKey: seenKey(tip, userId),
    queryFn: async () =>
      (await AsyncStorage.getItem(storageKey(tip, userId!))) !== null ||
      tipsInAccount(await savedUser()).includes(tip),
    enabled: !!userId,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

export function useMarkTipSeen(tip: Tip, userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    mutationFn: async () => {
      queryClient.setQueryData(seenKey(tip, userId), true);
      await AsyncStorage.setItem(storageKey(tip, userId!), "1");
      // This phone knows already, so nothing is lost when there is no internet.
      const known = tipsInAccount(await savedUser());
      if (!known.includes(tip)) {
        await supabase.auth.updateUser({ data: { tips_seen: [...known, tip] } });
      }
    },
  });
}
