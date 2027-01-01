import type { ScheduleChild } from "@/hooks/queries/useFamilySchedule";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { previousSchedule } from "@/lib/previousSchedule";
import { supabase } from "@/lib/supabase";
import { useQuery } from "@tanstack/react-query";

/** The days that children without a schedule had before, to begin from. Null until it is known. */
export function usePreviousSchedules(
  userId: string,
  children: readonly ScheduleChild[],
): Record<string, CustodyDrafts> | null {
  const missing = children.filter((child) => child.isMissing);
  const ids = missing.map((child) => child.id).sort();
  const { data, isLoading } = useQuery({
    // Under familyCalendar, so every change to custody refreshes this too.
    queryKey: ["familyCalendar", "previous", ids],
    queryFn: async () => {
      const [rows, approved] = await Promise.all([
        supabase
          .from("custody_schedules")
          .select("child_id, user_id, days_of_week, day_time_ranges, week_pattern")
          .in("child_id", ids),
        supabase
          .from("custody_schedule_change_requests")
          .select("child_id, requested_by, proposed_schedules")
          .in("child_id", ids)
          .eq("status", "approved")
          .order("reviewed_at", { ascending: false, nullsFirst: false })
          .limit(100),
      ]);
      if (rows.error) throw rows.error;
      if (approved.error) throw approved.error;
      return { rows: rows.data, approved: approved.data };
    },
    enabled: ids.length > 0,
    retry: 1,
  });
  if (isLoading) return null;
  if (!data) return {};
  return Object.fromEntries(
    missing.flatMap((child) => {
      const drafts = previousSchedule(child, userId, data.rows, data.approved);
      return drafts ? [[child.id, drafts]] : [];
    }),
  );
}
