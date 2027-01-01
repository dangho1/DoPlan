import { useChildren } from "@/hooks/queries/useChildren";
import { useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { isCancelled } from "@/lib/calendar/cancelled";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import { fetchOccurrenceExceptions } from "@/lib/calendar/exceptionsApi";
import { formatLocalDateKey, nextOccurrence } from "@/lib/calendar/utils";
import {
  cancelEventAlert,
  ensureNotificationPermission,
  eventAlertsEnabled,
  getPersistedReminders,
  scheduleActivityAlert,
} from "@/lib/eventNotifications";
import { translate } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import { useEffect, useRef } from "react";

/** Several changes in a row become one round. */
const WAIT_MS = 1500;
const DAYS_AHEAD = 366;

/**
 * Points this phone's reminders of repeating activities at the next time each
 * takes place, for all children and yourself: not one that was cancelled, or is in a break.
 */
export function useActivityReminders(userId: string | undefined) {
  const { data: children } = useChildren(userId);
  const { dataUpdatedAt: changedAt } = useFamilyCalendar(userId, undefined, new Date());
  /** What was planned last, so that nothing is done when nothing has changed. */
  const planned = useRef(new Map<string, string>());

  useEffect(() => {
    if (!userId || !children) return;
    let stopped = false;

    const plan = async () => {
      if (isOffline() || !(await ensureNotificationPermission(false))) return;
      const { activities: reminders, events } = await getPersistedReminders();
      // Called off, perhaps on somebody else's phone.
      if (Object.keys(events).length > 0) {
        const { data } = await supabase
          .from("calendar_events")
          .select("id, event_type")
          .in("id", Object.keys(events));
        for (const event of data ?? []) if (isCancelled(event)) await cancelEventAlert(event.id);
      }
      const ids = Object.keys(reminders);
      if (ids.length === 0) return;
      const enabled = await eventAlertsEnabled();

      const { data, error } = await supabase
        .from("recurring_activities")
        .select("*")
        .in("id", ids)
        .or(
          [
            ...(children.length > 0
              ? [`child_id.in.(${children.map((child) => child.id).join(",")})`]
              : []),
            `and(child_id.is.null,user_id.eq.${userId})`,
          ].join(","),
        )
        .eq("is_active", true);
      if (error) throw error;

      const now = new Date();
      const exceptions = indexOccurrenceExceptions(
        await fetchOccurrenceExceptions(
          data,
          formatLocalDateKey(now),
          formatLocalDateKey(
            new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS_AHEAD),
          ),
        ),
      );

      for (const activity of data) {
        const on = (date: Date) =>
          resolveOccurrence(
            activity.id,
            formatLocalDateKey(date),
            {
              name: activity.activity_name,
              start: activity.start_time.slice(0, 5),
              end: activity.end_time.slice(0, 5),
            },
            exceptions,
          );
        const next = nextOccurrence(activity, (date) => on(date)?.start ?? null, now);
        const title = next ? (on(next)?.name ?? activity.activity_name) : "";
        const minutesBefore = reminders[activity.id];
        const plan = JSON.stringify([next, title, minutesBefore, enabled]);
        if (stopped) return;
        if (planned.current.get(activity.id) === plan) continue;
        planned.current.set(activity.id, plan);

        if (!next) await cancelEventAlert(`activity:${activity.id}`);
        else
          await scheduleActivityAlert({
            activityId: activity.id,
            title,
            startTimeISO: next.toISOString(),
            childName: activity.child_id
              ? (children.find((child) => child.id === activity.child_id)?.name.trim() ?? "")
              : translate("custody.you"),
            minutesBefore,
            isSaved: true,
          });
      }
    };

    const timer = setTimeout(
      () => void plan().catch((error) => console.warn("[alerts] could not plan reminders:", error)),
      WAIT_MS,
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [changedAt, children, userId]);
}
