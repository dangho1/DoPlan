import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { translate } from "./i18n";
import { supabase } from "./supabase";

const EVENT_ALERTS_STORAGE_KEY = "@calendar_event_alerts_v1";

type EventAlertMap = Record<
  string,
  {
    notificationId: string;
    minutesBefore: number;
  }
>;

export type EventAlertOption = {
  label: string;
  minutesBefore: number | null;
};

/** Localised label for a reminder option (DOP-119). */
export function formatAlertLabel(minutesBefore: number | null): string {
  if (minutesBefore === null) return translate("alert.none");
  if (minutesBefore === 0) return translate("alert.atTime");
  if (minutesBefore < 60) {
    return translate("alert.minutesBefore", { count: `${minutesBefore}` });
  }
  if (minutesBefore < 1440) {
    const hours = minutesBefore / 60;
    return hours === 1
      ? translate("alert.hourBefore")
      : translate("alert.hoursBefore", { count: `${hours}` });
  }
  if (minutesBefore < 10080) {
    const days = minutesBefore / 1440;
    return days === 1
      ? translate("alert.dayBefore")
      : translate("alert.daysBefore", { count: `${days}` });
  }
  return translate("alert.weekBefore");
}

export const EVENT_ALERT_OPTIONS: EventAlertOption[] = [
  { label: "None", minutesBefore: null },
  { label: "At time of event", minutesBefore: 0 },
  { label: "5 minutes before", minutesBefore: 5 },
  { label: "10 minutes before", minutesBefore: 10 },
  { label: "15 minutes before", minutesBefore: 15 },
  { label: "30 minutes before", minutesBefore: 30 },
  { label: "1 hour before", minutesBefore: 60 },
  { label: "2 hours before", minutesBefore: 120 },
  { label: "1 day before", minutesBefore: 1440 },
  { label: "2 days before", minutesBefore: 2880 },
  { label: "1 week before", minutesBefore: 10080 },
];

let didInitNotificationConfig = false;

const loadEventAlertMap = async (): Promise<EventAlertMap> => {
  try {
    const stored = await AsyncStorage.getItem(EVENT_ALERTS_STORAGE_KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as EventAlertMap;
  } catch {
    return {};
  }
};

const saveEventAlertMap = async (map: EventAlertMap) => {
  try {
    await AsyncStorage.setItem(EVENT_ALERTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Best-effort persistence; scheduling still works even if storage write fails.
  }
};

const ensureNotificationPermission = async () => {
  if (Platform.OS === "web") return false;

  if (!didInitNotificationConfig) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("event-alerts", {
        name: "Event alerts",
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    didInitNotificationConfig = true;
  }

  const current = await Notifications.getPermissionsAsync();
  if (
    current.granted ||
    current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  ) {
    return true;
  }

  const requested = await Notifications.requestPermissionsAsync();
  return (
    requested.granted ||
    requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  );
};

const currentUserId = async () => {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
};

/**
 * Reminders live in `event_reminders` (DOP-98) so they survive a reinstall and
 * work on every device. The AsyncStorage map is still written as a fallback for
 * scheduling state (notification ids), not as the source of truth.
 */
const persistReminder = async ({
  eventId,
  activityId,
  minutesBefore,
}: {
  eventId?: string;
  activityId?: string;
  minutesBefore: number | null;
}) => {
  const userId = await currentUserId();
  if (!userId || (!eventId && !activityId)) return;

  try {
    const targetColumn = eventId ? "event_id" : "activity_id";
    const targetValue = (eventId ?? activityId)!;

    await supabase
      .from("event_reminders")
      .delete()
      .eq("user_id", userId)
      .eq(targetColumn, targetValue);

    if (minutesBefore === null) return;

    await supabase.from("event_reminders").insert({
      user_id: userId,
      event_id: eventId ?? null,
      activity_id: activityId ?? null,
      minutes_before: minutesBefore,
    });
  } catch (error) {
    console.warn("[alerts] could not persist reminder:", error);
  }
};

export const getEventAlertPreference = async (eventId: string) => {
  if (!eventId) return null;

  const { data } = await supabase
    .from("event_reminders")
    .select("minutes_before")
    .eq("event_id", eventId)
    .maybeSingle();

  if (data) return data.minutes_before;

  const map = await loadEventAlertMap();
  return map[eventId]?.minutesBefore ?? null;
};

export type PersistedReminders = {
  events: Record<string, number>;
  activities: Record<string, number>;
};

/** Every stored reminder for the signed-in user, for rescheduling on launch. */
export const getPersistedReminders = async (): Promise<PersistedReminders> => {
  const result: PersistedReminders = { events: {}, activities: {} };

  try {
    const { data, error } = await supabase
      .from("event_reminders")
      .select("event_id, activity_id, minutes_before");

    if (error || !data) return result;

    for (const row of data) {
      if (row.event_id) result.events[row.event_id] = row.minutes_before;
      if (row.activity_id) result.activities[row.activity_id] = row.minutes_before;
    }
  } catch {
    // Offline: scheduling falls back to the local map.
  }

  return result;
};

export const cancelEventAlert = async (eventId: string) => {
  if (!eventId || Platform.OS === "web") return;

  const map = await loadEventAlertMap();
  const existing = map[eventId];
  if (existing?.notificationId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(
        existing.notificationId,
      );
    } catch {
      // Notification might already have fired or been removed.
    }
  }

  delete map[eventId];
  await saveEventAlertMap(map);
  await persistReminder({ eventId, minutesBefore: null });
};

export const scheduleEventAlert = async ({
  eventId,
  title,
  startTimeISO,
  childName,
  minutesBefore,
}: {
  eventId: string;
  title: string;
  startTimeISO: string;
  childName: string;
  minutesBefore: number | null;
}) => {
  if (!eventId) return;

  if (minutesBefore === null) {
    await cancelEventAlert(eventId);
    return;
  }

  if (!(await eventAlertsEnabled())) {
    await cancelEventAlert(eventId);
    return;
  }

  if (!(await ensureNotificationPermission())) return;

  const eventStartMs = new Date(startTimeISO).getTime();
  if (Number.isNaN(eventStartMs)) return;

  const triggerMs = eventStartMs - minutesBefore * 60 * 1000;
  if (triggerMs <= Date.now()) {
    await cancelEventAlert(eventId);
    return;
  }

  const map = await loadEventAlertMap();
  const existing = map[eventId];
  if (existing?.notificationId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(
        existing.notificationId,
      );
    } catch {
      // Notification might already have fired or been removed.
    }
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: `Upcoming event for ${childName}`,
      body: title,
      sound: true,
      data: { eventId, startTimeISO },
    },
    trigger: {
      ...(Platform.OS === "android" ? { channelId: "event-alerts" } : {}),
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(triggerMs),
    } as Notifications.DateTriggerInput,
  });

  map[eventId] = { notificationId, minutesBefore };
  await saveEventAlertMap(map);
  await persistReminder({ eventId, minutesBefore });
};

/**
 * Schedule the next occurrence of a recurring activity. The calendar calls this
 * on load, so the alert always points at the upcoming week.
 */
export const scheduleActivityAlert = async ({
  activityId,
  title,
  startTimeISO,
  childName,
  minutesBefore,
}: {
  activityId: string;
  title: string;
  startTimeISO: string;
  childName: string;
  minutesBefore: number | null;
}) => {
  const key = `activity:${activityId}`;

  if (minutesBefore === null) {
    await cancelEventAlert(key);
    await persistReminder({ activityId, minutesBefore: null });
    return;
  }

  if (!(await eventAlertsEnabled())) {
    await cancelEventAlert(key);
    return;
  }

  if (!(await ensureNotificationPermission())) return;

  const eventStartMs = new Date(startTimeISO).getTime();
  if (Number.isNaN(eventStartMs)) return;

  const triggerMs = eventStartMs - minutesBefore * 60 * 1000;
  if (triggerMs <= Date.now()) {
    await cancelEventAlert(key);
    return;
  }

  const map = await loadEventAlertMap();
  const existing = map[key];
  if (existing?.notificationId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(
        existing.notificationId,
      );
    } catch {
      // Already fired or removed.
    }
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: `${title} for ${childName}`,
      body: "Recurring activity",
      sound: true,
      data: { activityId, startTimeISO },
    },
    trigger: {
      ...(Platform.OS === "android" ? { channelId: "event-alerts" } : {}),
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(triggerMs),
    } as Notifications.DateTriggerInput,
  });

  map[key] = { notificationId, minutesBefore };
  await saveEventAlertMap(map);
  await persistReminder({ activityId, minutesBefore });
};

export const rescheduleEventAlertFromPreference = async ({
  eventId,
  title,
  startTimeISO,
  childName,
}: {
  eventId: string;
  title: string;
  startTimeISO: string;
  childName: string;
}) => {
  if (!eventId) return;

  const minutesBefore = await getEventAlertPreference(eventId);
  if (minutesBefore === null) return;

  await scheduleEventAlert({
    eventId,
    title,
    startTimeISO,
    childName,
    minutesBefore,
  });
};

/** Whether the user still wants local event/activity reminders (DOP-120). */
export const eventAlertsEnabled = async () => {
  try {
    const { data } = await supabase
      .from("notification_preferences")
      .select("event_alerts_enabled")
      .maybeSingle();
    return data?.event_alerts_enabled ?? true;
  } catch {
    return true;
  }
};

/** Turn every scheduled reminder off and forget the local map. */
export const cancelAllEventAlerts = async () => {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Nothing scheduled.
  }
  await saveEventAlertMap({});
};
