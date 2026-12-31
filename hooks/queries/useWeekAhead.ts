import { BREAK_TYPES } from "@/lib/calendar/breaks";
import { supabase } from "@/lib/supabase";
import { COUNT_DAYS, COUNT_FROM_DAYS } from "@/lib/weekAhead";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const storageKey = (userId: string) => `doplan-week-seen-${userId}`;
const seenKey = (userId: string | undefined) => ["weekSeen", userId];

/** The last week that was looked through on this phone, as its Monday. Undefined until known. */
export function useWeekSeen(userId: string | undefined) {
  return useQuery({
    queryKey: seenKey(userId),
    queryFn: () => AsyncStorage.getItem(storageKey(userId!)),
    enabled: !!userId,
    staleTime: Infinity,
    networkMode: "always",
    meta: { persist: false },
  });
}

export function useMarkWeekSeen(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (monday: string) => {
      queryClient.setQueryData(seenKey(userId), monday);
      await AsyncStorage.setItem(storageKey(userId!), monday);
    },
  });
}

/** The next break that is soon, for any of the children or yourself. */
export function useNextBreak(userId: string | undefined, childIds: readonly string[]) {
  return useQuery({
    // Asked again with the calendar.
    queryKey: ["familyCalendar", "nextBreak", userId, childIds],
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const now = new Date();
      const dayFrom = (count: number) =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + count).toISOString();
      const mine = `and(child_id.is.null,user_id.eq.${userId!})`;
      const { data, error } = await supabase
        .from("calendar_events")
        .select("activity_name, start_time")
        .in("event_type", BREAK_TYPES)
        .eq("approval_status", "approved")
        .or(childIds.length > 0 ? `child_id.in.(${childIds.join(",")}),${mine}` : mine)
        .gte("start_time", dayFrom(COUNT_FROM_DAYS))
        .lt("start_time", dayFrom(COUNT_DAYS + 1))
        .order("start_time")
        .limit(1);
      if (error) throw error;
      return data[0] ?? null;
    },
  });
}
