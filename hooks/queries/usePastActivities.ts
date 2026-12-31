import { BREAK_TYPES } from "@/lib/calendar/breaks";
import { pastFromEvent, type PastActivity } from "@/lib/calendar/pastActivities";
import { supabase } from "@/lib/supabase";
import { useQuery } from "@tanstack/react-query";

const MONTHS_BACK = 12;
const MAX_EVENTS = 500;

/** What has been in the calendar the last year, for suggestions while writing. */
export function usePastActivities(userId: string | undefined, enabled: boolean) {
  return useQuery({
    // Under upcomingEvents, so something just added is suggested next time.
    queryKey: ["upcomingEvents", "past", userId],
    enabled: enabled && !!userId,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<PastActivity[]> => {
      const since = new Date();
      since.setMonth(since.getMonth() - MONTHS_BACK);
      const [events, series] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("activity_name, child_id, start_time, end_time, location")
          .gte("start_time", since.toISOString())
          .neq("approval_status", "declined")
          // Days off are added in a form of their own.
          .or(`event_type.is.null,event_type.not.in.(${BREAK_TYPES.join(",")})`)
          .order("start_time", { ascending: false })
          .limit(MAX_EVENTS),
        supabase
          .from("recurring_activities")
          .select("activity_name, child_id, start_time, end_time, location, created_at")
          .neq("approval_status", "declined"),
      ]);
      if (events.error) throw events.error;
      if (series.error) throw series.error;
      return [
        ...events.data.map(pastFromEvent),
        ...series.data.map((item) => ({
          name: item.activity_name.trim(),
          childId: item.child_id,
          start: item.start_time.slice(0, 5),
          end: item.end_time.slice(0, 5),
          location: item.location?.trim() || null,
          at: item.created_at ?? since.toISOString(),
          isSeries: true,
        })),
      ].filter(({ name }) => name);
    },
  });
}
