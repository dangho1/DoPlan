import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Keeps the calendar, the bell and the number of unread messages up to date. */
export function useCalendarRealtime() {
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel(`calendar-updates-${userId}-${Date.now()}`);
    const watch = (table: string, refresh: () => void) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    };
    const refreshCalendar = () => {
      void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    };
    const refreshEvents = () => {
      refreshCalendar();
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
      void queryClient.invalidateQueries({ queryKey: ["upcomingEvents"] });
      void queryClient.invalidateQueries({ queryKey: ["pendingActivities"] });
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    };
    const refreshCustodyRequests = () => {
      void queryClient.invalidateQueries({ queryKey: ["custodyOverrideRequests"] });
      void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    };

    for (const table of ["calendar_events", "recurring_activities", "recurring_activity_exceptions"]) {
      watch(table, refreshEvents);
    }

    watch("messages", () => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    });
    watch("custody_overrides", refreshCalendar);
    watch("custody_schedules", refreshCalendar);
    watch("custody_override_requests", refreshCustodyRequests);
    watch("custody_schedule_change_requests", refreshCustodyRequests);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        refreshEvents();
        refreshCustodyRequests();
      }
    });

    return () => { void supabase.removeChannel(channel); };
  }, [queryClient, userId]);
}
