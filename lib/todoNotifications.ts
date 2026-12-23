import { ensureNotificationPermission, eventAlertsEnabled } from "@/lib/eventNotifications";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const PREFIX = "todo:";
/** iOS keeps 64 for the whole app, and events need some of them. */
const MAX_SCHEDULED = 30;

export type PlannedNotification = { id: string; at: Date; title: string; body: string };

let running: Promise<void> = Promise.resolve();

/** Makes the phone's scheduled to-do reminders exactly these. */
export function syncTodoReminders(planned: readonly PlannedNotification[]): Promise<void> {
  // One at a time, or two runs would undo each other.
  running = running.then(() => replaceAll(planned)).catch((error) => {
    console.warn("[todos] could not schedule reminders:", error);
  });
  return running;
}

async function replaceAll(planned: readonly PlannedNotification[]) {
  if (Platform.OS === "web") return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const { identifier } of scheduled) {
    if (identifier.startsWith(PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
  }
  if (planned.length === 0) return;
  // Asks nothing: this also runs when the app starts.
  if (!(await eventAlertsEnabled()) || !(await ensureNotificationPermission(false))) return;

  const next = [...planned].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_SCHEDULED);
  for (const { id, at, title, body } of next) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${id}`,
      content: { title, body, sound: true, data: { target: "todos" } },
      trigger: {
        ...(Platform.OS === "android" ? { channelId: "event-alerts" } : {}),
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
      } as Notifications.DateTriggerInput,
    });
  }
}
