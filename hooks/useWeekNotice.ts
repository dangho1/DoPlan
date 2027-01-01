import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/lib/supabase";
import { readWeekNotice } from "@/lib/weekAhead";
import type { User } from "@supabase/supabase-js";
import { useMutation, useQueryClient } from "@tanstack/react-query";

const USER_KEY = ["auth", "currentUser"];

/** When the notice about the week ahead comes on Sundays. Null when it is turned off. */
export function useWeekNotice() {
  const { data: user } = useCurrentUser();
  return { time: readWeekNotice(user?.user_metadata?.week_notice), isKnown: !!user };
}

/** Saved with the account, so that it is the same on every phone. */
export function useSaveWeekNotice() {
  const queryClient = useQueryClient();
  const show = (user: User | null | undefined) => queryClient.setQueryData(USER_KEY, user);
  return useMutation({
    mutationFn: async (time: string | null) => {
      const { data, error } = await supabase.auth.updateUser({
        data: { week_notice: time ?? "off" },
      });
      if (error) throw error;
      return data.user;
    },
    // Shown at once, and put back if it could not be saved.
    onMutate: async (time) => {
      await queryClient.cancelQueries({ queryKey: USER_KEY });
      const before = queryClient.getQueryData<User | null>(USER_KEY);
      if (before) {
        show({ ...before, user_metadata: { ...before.user_metadata, week_notice: time ?? "off" } });
      }
      return { before };
    },
    onSuccess: (user) => show(user),
    onError: (_error, _time, context) => {
      if (context?.before) show(context.before);
    },
  });
}
