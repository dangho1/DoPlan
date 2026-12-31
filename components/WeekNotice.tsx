import { useNotificationPreferences } from "@/hooks/queries/useNotificationPreferences";
import { useWeekSeen } from "@/hooks/queries/useWeekAhead";
import { useWeek } from "@/hooks/useWeek";
import { useWeekNotice } from "@/hooks/useWeekNotice";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { syncReminders, type PlannedNotification } from "@/lib/plannedNotifications";
import { weekNotices } from "@/lib/weekAhead";
import { useEffect } from "react";

/** Several changes in a row become one round. */
const WAIT_MS = 1500;

/** Keeps this phone's notice about the week ahead in step with the calendar. Draws nothing. */
export function WeekNotice({ userId }: { userId: string | undefined }) {
  const { time, isKnown } = useWeekNotice();
  const { data: preferences } = useNotificationPreferences(userId);
  const reminds = preferences?.event_alerts_enabled !== false;

  // Signed out, what was yours goes away. Nothing is planned by whoever turned it off.
  const isOff = isKnown && (!time || !reminds);
  useEffect(() => {
    if (isOff) void syncReminders("week", []);
  }, [isOff]);
  useEffect(() => {
    if (!userId) return;
    return () => void syncReminders("week", []);
  }, [userId]);

  return userId && isKnown && time && reminds ? <Plan userId={userId} time={time} /> : null;
}

function Plan({ userId, time }: { userId: string; time: string }) {
  const { t } = useLanguage();
  const { data: seen } = useWeekSeen(userId);
  const [first, second] = weekNotices(new Date(), time);
  const lines = [useWeek(userId, first.monday), useWeek(userId, second.monday)];

  const isLoaded = seen !== undefined && lines.every((line) => line !== null);
  const planned = [first, second].flatMap(({ at, monday }, index): PlannedNotification[] => {
    const day = formatLocalDateKey(monday);
    const texts = lines[index]?.map(({ text }) => text) ?? [];
    // Looked through already, or nothing on.
    if (texts.length === 0 || seen === day) return [];
    return [
      { id: day, at, title: t("week.next"), body: `${texts.join(". ")}.`, data: { target: "week" } },
    ];
  });

  // As text, or every drawing would plan it again.
  const key = JSON.stringify(planned);
  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(() => {
      const next = (JSON.parse(key) as PlannedNotification[]).map((one) => ({
        ...one,
        at: new Date(one.at),
      }));
      void syncReminders("week", next);
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [isLoaded, key]);

  return null;
}
