import * as Notifications from "expo-notifications";
import { queryClient } from "@/lib/queryClient";
import { router, useRootNavigationState } from "expo-router";
import { onlineManager } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import {
  readPushTarget,
  registerPushNotifications,
  retryPushRegistration,
  silencePhone,
  updatePushLanguage,
  type PushTarget,
} from "@/lib/pushNotifications";
import { answerNotification, setUpNotificationButtons } from "@/lib/answerNotification";
import { useLanguage } from "@/lib/i18n";
import { readAnswer, type NotificationAnswer } from "@/lib/notificationAnswers";

/** Requests and answers live there, whichever child they are about. */
const openInbox = () => router.navigate("/inbox");

function openTarget(target: PushTarget) {
  switch (target.target) {
    case "chat":
      if (target.conversationId) {
        router.push(
          {
            pathname: "/(tabs)/friends/[conversationId]",
            params: { conversationId: target.conversationId },
          },
          // Keep the message list underneath, so Back has somewhere to go.
          { withAnchor: true },
        );
      } else {
        router.push("/(tabs)/friends");
      }
      break;
    case "inbox":
      openInbox();
      break;
    case "calendar":
      // Something to answer, an answer or a reminder, unless it only informs.
      if (!target.info) {
        openInbox();
        break;
      }
      router.push({
        pathname: "/child/calendar",
        params: { childId: target.childId, date: target.date },
      });
      break;
    case "expenses":
      if (target.childId) {
        router.push({
          pathname: "/child/economics",
          params: { childId: target.childId },
        });
      }
      break;
    case "todos":
      router.push("/todos");
      break;
    case "event":
      void queryClient.invalidateQueries({ queryKey: ["guests"] });
      router.push({ pathname: "/event/[id]", params: { id: target.eventId } });
      break;
    case "pro":
      router.push("/paywall");
      break;
    case "top":
      void queryClient.invalidateQueries({ queryKey: ["handoverNotes"] });
      router.navigate("/(tabs)");
      break;
    default:
      router.push("/(tabs)");
      break;
  }
}

/**
 * Registers this device for push while signed in, silences it on sign out, and routes a tapped notification to the relevant screen.
 *
 * Routing waits for two things on a cold start: the restored session (the
 * auth screen has no tabs to navigate to) and the root navigator. Calling
 * `router.push` before either exists left the app on a blank launch screen
 * when a chat notification was tapped (DOP-151).
 */
export function usePushNotifications(userId: string | undefined) {
  const { language } = useLanguage();
  const rootNavigationState = useRootNavigationState();
  const navigationReady = Boolean(rootNavigationState?.key);
  const pendingTarget = useRef<{ target: PushTarget; answer: NotificationAnswer | null } | null>(
    null,
  );
  const handledResponseIds = useRef(new Set<string>());

  useEffect(() => {
    if (!userId) return;
    registerPushNotifications(userId);

    // A phone that could not register at the start would get no pushes until
    // the app was closed and opened again.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void retryPushRegistration(userId);
    });
    const stopListening = onlineManager.subscribe((online) => {
      if (online) void retryPushRegistration(userId);
    });

    return () => {
      appState.remove();
      stopListening();
      void silencePhone();
    };
  }, [userId]);

  // Before registration finishes this does nothing: registering saves the
  // language itself.
  useEffect(() => {
    if (userId) void updatePushLanguage(userId, language);
  }, [userId, language]);

  useEffect(() => {
    void setUpNotificationButtons().catch((error) =>
      console.warn("[push] could not set up the buttons:", error),
    );
  }, [language]);

  const flushPendingTarget = useCallback(() => {
    if (!userId || !navigationReady) return;
    const pending = pendingTarget.current;
    if (!pending) return;
    const { target, answer } = pending;

    pendingTarget.current = null;
    if (answer) {
      void answerNotification(answer, userId).then((done) => {
        if (!done) openTarget(target);
      });
      return;
    }
    try {
      openTarget(target);
    } catch (error) {
      console.warn("[push] could not open notification target:", error);
      pendingTarget.current = pending;
    }
  }, [navigationReady, userId]);

  const enqueueResponse = useCallback(
    (response: Notifications.NotificationResponse) => {
      const responseId = response.notification.request.identifier;
      if (handledResponseIds.current.has(responseId)) return;
      handledResponseIds.current.add(responseId);

      const data = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const target = readPushTarget(data);
      if (!target) return;

      pendingTarget.current = { target, answer: readAnswer(response.actionIdentifier, data) };
      flushPendingTarget();

      // Consume the response so a remount does not route a second time.
      void Notifications.clearLastNotificationResponseAsync().catch(
        () => undefined,
      );
    },
    [flushPendingTarget],
  );

  // The session or navigator became ready after the response was received.
  useEffect(() => {
    flushPendingTarget();
  }, [flushPendingTarget]);

  useEffect(() => {
    let mounted = true;

    // A notification tapped while the app was closed.
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (mounted && response) enqueueResponse(response);
      })
      .catch(() => undefined);

    const subscription =
      Notifications.addNotificationResponseReceivedListener(enqueueResponse);

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [enqueueResponse]);
}
