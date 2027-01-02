import { cancelAllEventAlerts } from "@/lib/eventNotifications";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";
import { getLanguage, translate, type Language } from "@/lib/i18n";

/**
 * Expo push registration (DOP-92).
 *
 * The database triggers in `supabase/push_notifications.sql` send pushes to
 * every token registered here. Registration is optional: if the user has no
 * permission, or this is a simulator, we simply store nothing.
 */

const projectId = (
  Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
)?.eas?.projectId;

let currentToken: string | null = null;
/** Switching the phone off, which must be over before it is switched on again. */
let silencing: Promise<void> = Promise.resolve();

/** Signing out does not wait longer than this for a slow connection. */
const UNREGISTER_WAIT_MS = 4000;

const getToken = async () =>
  (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;

// Foreground notifications should still be visible; tapping one is handled in
// usePushNotifications.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldSetBadge: true,
    shouldPlaySound: false,
  }),
});

/** With `ask` false it never brings up the permission question. */
export async function registerPushNotifications(
  userId: string,
  ask = true,
): Promise<void> {
  try {
    // Expo Go no longer supports remote push on Android, and simulators have no
    // push token. Fail quietly — the app works fine without notifications.
    if (!Device.isDevice) return;
    await silencing;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: translate("notifications.channelFamily"),
        importance: Notifications.AndroidImportance.DEFAULT,
        lightColor: "#2E6B55",
      });
    }

    const { data: preferences } = await supabase
      .from("notification_preferences")
      .select("push_enabled")
      .maybeSingle();

    if (preferences && preferences.push_enabled === false) return;

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted" && ask) {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== "granted") return;

    const token = await getToken();
    if (!token) return;

    const { error } = await supabase.from("push_tokens").upsert(
      {
        user_id: userId,
        token,
        platform: Platform.OS,
        // The database writes each push in this language.
        language: getLanguage(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,token" },
    );

    if (error) {
      console.warn("[push] could not save token:", error.message);
      return;
    }

    currentToken = token;
  } catch (error) {
    console.warn("[push] registration skipped:", error);
  }
}

/** Tries again when the first try failed, e.g. because there was no internet. */
export async function retryPushRegistration(userId: string): Promise<void> {
  if (!currentToken) await registerPushNotifications(userId, false);
}

/** The language was changed in the app: later pushes should follow. */
export async function updatePushLanguage(
  userId: string,
  language: Language,
): Promise<void> {
  if (!currentToken) return;
  const { error } = await supabase
    .from("push_tokens")
    .update({ language })
    .eq("user_id", userId)
    .eq("token", currentToken);
  if (error) console.warn("[push] could not save language:", error.message);
}

/**
 * Remove this device's token, so that it stops receiving pushes. Only works
 * while still signed in: the database refuses it afterwards.
 */
export async function unregisterPushNotifications(
  userId: string,
): Promise<void> {
  try {
    // Saved at an earlier start, when this one had no internet.
    const token =
      currentToken ??
      (Device.isDevice && (await Notifications.getPermissionsAsync()).granted
        ? await getToken()
        : null);
    if (!token) return;
    const { error } = await supabase
      .from("push_tokens")
      .delete()
      .eq("user_id", userId)
      .eq("token", token);
    if (error) console.warn("[push] unregister failed:", error.message);
  } catch (error) {
    console.warn("[push] unregister failed:", error);
  } finally {
    currentToken = null;
  }
}

/** The same before signing out, which goes on even if this takes too long. */
export const unregisterBeforeSignOut = (userId: string): Promise<void> =>
  Promise.race([
    unregisterPushNotifications(userId),
    new Promise<void>((resolve) => setTimeout(resolve, UNREGISTER_WAIT_MS)),
  ]);

/**
 * Nobody is signed in on this phone: it takes no more pushes, whatever the
 * database still has, and forgets the reminders planned on it. Signing in
 * registers it again.
 */
export function silencePhone(): Promise<void> {
  currentToken = null;
  silencing = (async () => {
    if (Platform.OS === "web") return;
    await cancelAllEventAlerts();
    for (const step of [
      () => Notifications.dismissAllNotificationsAsync(),
      () => Notifications.setBadgeCountAsync(0),
      async () => {
        if (Device.isDevice) await Notifications.unregisterForNotificationsAsync();
      },
    ]) {
      await step().catch((error: unknown) => console.warn("[push] could not silence:", error));
    }
  })().catch((error) => console.warn("[push] could not silence:", error));
  return silencing;
}

export type PushTarget =
  | { target: "todos" }
  /** The top of Home. */
  | { target: "top" }
  | { target: "chat"; conversationId?: string }
  | { target: "calendar"; childId: string; date?: string; info: boolean }
  | { target: "inbox" }
  | { target: "pro" }
  | { target: "event"; eventId: string }
  | { target: "expenses"; childId?: string };

export function readPushTarget(
  data: Record<string, unknown> | undefined,
): PushTarget | null {
  if (!data) return null;

  switch (data.target) {
    // An invitation to share a child.
    case "home":
      return { target: "inbox" };
    case "handover":
    case "week":
      return { target: "top" };
    case "todos":
      return { target: "todos" };
    // Somebody invited has answered.
    case "guests":
      return typeof data.eventId === "string" ? { target: "event", eventId: data.eventId } : null;
    case "pro":
      return { target: "pro" };
    case "chat":
      return {
        target: "chat",
        conversationId:
          typeof data.conversationId === "string"
            ? data.conversationId
            : undefined,
      };
    case "calendar": {
      if (typeof data.childId !== "string") return null;
      const start = typeof data.start === "string" && data.start.includes("T")
        ? new Date(data.start) : null;
      const date = typeof data.date === "string" && parseLocalDateInput(data.date)
        ? data.date : start && !isNaN(start.getTime()) ? formatLocalDateKey(start) : undefined;
      return { target: "calendar", childId: data.childId, date, info: data.info === true };
    }
    case "child":
      // Sent for requests and the answers to them, and nothing else.
      return { target: "inbox" };
    case "expenses":
      return {
        target: "expenses",
        childId: typeof data.childId === "string" ? data.childId : undefined,
      };
    default:
      return null;
  }
}
