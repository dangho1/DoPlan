import { ensureNotificationPermission, eventAlertsEnabled } from "@/lib/eventNotifications";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/** iOS keeps 64 for the whole app, and events need some of them. */
const KINDS = {
  todo: { prefix: "todo:", max: 30 },
  packing: { prefix: "packing:", max: 8 },
  week: { prefix: "week:", max: 2 },
  // About money, so it does not go with the reminders about events.
  trial: { prefix: "trial:", max: 1 },
} as const;

type Kind = keyof typeof KINDS;

export type PlannedNotification = {
  id: string;
  at: Date;
  title: string;
  body: string;
  /** Where a tap on it leads. */
  data: Record<string, unknown>;
  /** Which buttons it has when it is held down. */
  category?: string;
};

let running: Promise<void> = Promise.resolve();

/** Makes the phone's scheduled reminders of one kind exactly these. */
export function syncReminders(kind: Kind, planned: readonly PlannedNotification[]): Promise<void> {
  // One at a time, or two runs would undo each other.
  running = running.then(() => replaceAll(kind, planned)).catch((error) => {
    console.warn(`[${kind}] could not schedule reminders:`, error);
  });
  return running;
}

async function replaceAll(kind: Kind, planned: readonly PlannedNotification[]) {
  if (Platform.OS === "web") return;
  const { prefix, max } = KINDS[kind];
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const { identifier } of scheduled) {
    if (identifier.startsWith(prefix)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
  }
  if (planned.length === 0) return;
  // Asks nothing: this also runs when the app starts.
  if ((kind !== "trial" && !(await eventAlertsEnabled())) || !(await ensureNotificationPermission(false))) return;

  const next = [...planned].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, max);
  for (const { id, at, title, body, data, category } of next) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${prefix}${id}`,
      content: { title, body, sound: true, data, ...(category ? { categoryIdentifier: category } : {}) },
      trigger: {
        ...(Platform.OS === "android" ? { channelId: "event-alerts" } : {}),
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
      } as Notifications.DateTriggerInput,
    });
  }
}
