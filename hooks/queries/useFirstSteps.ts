import { useWaitingRows } from "@/hooks/queries/useOutbox";
import { allOf } from "@/lib/allOf";
import { isValidBirthDate } from "@/lib/dateUtils";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** Whether anything at all has been planned or written down. Undefined until that is known. */
export function useHasBegun(userId: string | undefined, childIds: readonly string[], enabled: boolean) {
  const queryClient = useQueryClient();
  const waitingEvents = useWaitingRows("calendar_events").length > 0;
  const { data } = useQuery({
    // Asked again with the calendar, so also right after something was added.
    queryKey: ["familyCalendar", "begun", userId, childIds],
    enabled: enabled && !!userId,
    staleTime: 60 * 1000,
    queryFn: async () => {
      // Once there is something, it stays that way for as long as the app is open.
      const before = queryClient.getQueryData<{ hasPlans: boolean; hasTodos: boolean }>([
        "familyCalendar", "begun", userId, childIds,
      ]);
      if (before?.hasPlans && before.hasTodos) return before;
      const mine = `and(child_id.is.null,user_id.eq.${userId!})`;
      const [events, activities, todos] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("id")
          .or(childIds.length > 0 ? `child_id.in.(${childIds.join(",")}),${mine}` : mine)
          .limit(1),
        supabase
          .from("recurring_activities")
          .select("id")
          .or(childIds.length > 0 ? `child_id.in.(${childIds.join(",")}),${mine}` : mine)
          .limit(1),
        // Also those done long ago, which the list no longer has.
        supabase.from("todos").select("id").limit(1),
      ]);
      if (events.error) throw events.error;
      if (activities.error) throw activities.error;
      return {
        hasPlans: events.data.length + activities.data.length > 0,
        // Without the to-do list in the database there is nothing to begin with.
        hasTodos: !!todos.error || todos.data.length > 0,
      };
    },
  });
  return data && { ...data, hasPlans: data.hasPlans || waitingEvents };
}

export function useSaveBirthdays() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (birthdays: { id: string; date: string }[]) => {
      if (!birthdays.every(({ date }) => isValidBirthDate(date))) throw new Error("invalid-birth-date");
      await allOf(
        birthdays.map(async ({ id, date }) => {
          const { data, error } = await supabase
            .from("children")
            .update({ date_of_birth: date })
            .eq("id", id)
            .select("id");
          if (error) throw error;
          if (data.length === 0) throw new Error("child is gone");
        }),
      );
    },
    onSettled: (_data, _error, birthdays) =>
      Promise.all(
        [["children"], ["familyCalendar"], ...birthdays.map(({ id }) => ["child", id])].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
