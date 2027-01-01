import {
  scheduleEventAlert,
  setActivityReminder,
} from "@/lib/eventNotifications";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** One row for each child it is for. */
export type ReminderTarget =
  | { kind: "event"; rows: { id: string; childName: string }[]; title: string; startTimeISO: string }
  | { kind: "activity"; rows: { id: string }[] };

const reminderKey = ({ kind, rows }: ReminderTarget) => [
  "eventReminder",
  kind,
  rows.map(({ id }) => id).sort().join(","),
];

/** How long before an event you have chosen to be reminded. Null is not at all. */
export function useEventReminder(target: ReminderTarget) {
  return useQuery({
    queryKey: reminderKey(target),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_reminders")
        .select("minutes_before")
        .in(target.kind === "event" ? "event_id" : "activity_id", target.rows.map(({ id }) => id))
        .limit(1);
      if (error) throw error;
      return data[0]?.minutes_before ?? null;
    },
    enabled: target.rows.length > 0,
    staleTime: 0,
  });
}

export function useSetEventReminder(target: ReminderTarget) {
  const queryClient = useQueryClient();
  const queryKey = reminderKey(target);

  return useMutation({
    mutationFn: async (minutesBefore: number | null) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, minutesBefore);
      if (target.kind === "activity") {
        for (const { id } of target.rows) await setActivityReminder(id, minutesBefore);
        return;
      }
      for (const { id, childName } of target.rows) {
        await scheduleEventAlert({
          eventId: id,
          childName,
          title: target.title,
          startTimeISO: target.startTimeISO,
          minutesBefore,
        });
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      // The next time of what repeats is worked out when the calendar is fresh.
      if (target.kind === "activity") {
        void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
      }
    },
  });
}
