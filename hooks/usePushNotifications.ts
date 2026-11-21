import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import {
  readPushTarget,
  registerPushNotifications,
  unregisterPushNotifications,
  type PushTarget,
} from "@/lib/pushNotifications";

function openTarget(target: PushTarget) {
  switch (target.target) {
    case "chat":
      if (target.conversationId) {
        router.push({
          pathname: "/(tabs)/friends/[conversationId]",
          params: { conversationId: target.conversationId },
        });
      } else {
        router.push("/(tabs)/friends");
      }
      break;
    case "child":
      if (target.childId) {
        router.push({
          pathname: "/child/menu",
          params: { childId: target.childId },
        });
      }
      break;
    case "expenses":
      if (target.childId) {
        router.push({
          pathname: "/child/economics",
          params: { childId: target.childId },
        });
      }
      break;
    case "home":
    default:
      router.push("/(tabs)");
      break;
  }
}

/**
 * Registers this device for push while signed in, removes the token on sign
 * out, and routes a tapped notification to the relevant screen.
 */
export function usePushNotifications(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    registerPushNotifications(userId);

    return () => {
      unregisterPushNotifications(userId);
    };
  }, [userId]);

  useEffect(() => {
    // A notification tapped while the app was closed.
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const target = readPushTarget(
        response.notification.request.content.data as
          | Record<string, unknown>
          | undefined,
      );
      if (target) openTarget(target);
    });

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const target = readPushTarget(
          response.notification.request.content.data as
            | Record<string, unknown>
            | undefined,
        );
        if (target) openTarget(target);
      },
    );

    return () => subscription.remove();
  }, []);
}
