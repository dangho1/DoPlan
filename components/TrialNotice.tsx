import { useNotificationPreferences } from "@/hooks/queries/useNotificationPreferences";
import { useTrialEnding } from "@/hooks/useTrialEnding";
import { useLanguage } from "@/lib/i18n";
import { syncReminders } from "@/lib/plannedNotifications";
import { useSubscription } from "@/lib/subscription";
import { trialReminderAt } from "@/lib/trialReminder";
import { useEffect } from "react";

/** Plans the notice that a free trial is about to become a paid one. Draws nothing. */
export function TrialNotice({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { proStatus, isStatusKnown } = useSubscription();
  const { data: preferences } = useNotificationPreferences(userId);
  const body = useTrialEnding();
  const title = t("paywall.trialEndsTitle");
  const isOn = preferences?.push_enabled !== false;
  // Turning the event reminders off clears the phone of all that is planned.
  const hasEventAlerts = preferences?.event_alerts_enabled;

  // Signed out, what was yours goes away.
  useEffect(() => {
    if (!userId) return;
    return () => void syncReminders("trial", []);
  }, [userId]);

  useEffect(() => {
    // Without an answer from the store, what is planned stays.
    if (!userId || !isStatusKnown) return;
    const at = isOn && body ? trialReminderAt(proStatus, new Date()) : null;
    void syncReminders(
      "trial",
      at && body ? [{ id: "ends", at, title, body, data: { target: "pro" } }] : [],
    );
  }, [userId, isStatusKnown, isOn, hasEventAlerts, proStatus, title, body]);

  return null;
}
