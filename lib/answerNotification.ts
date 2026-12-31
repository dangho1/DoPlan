import { showToast } from "@/components/ui";
import { todosQuery, updateTodos } from "@/hooks/queries/useTodos";
import { AlreadyDecidedError, decideOverrideRequests } from "@/lib/calendar/custodyRequestsApi";
import { translate } from "@/lib/i18n";
import {
  APPROVE_ACTION,
  DECLINE_ACTION,
  DONE_ACTION,
  REQUEST_CATEGORY,
  TODO_CATEGORY,
  type NotificationAnswer,
} from "@/lib/notificationAnswers";
import { queryClient } from "@/lib/queryClient";
import * as Notifications from "expo-notifications";
import { Alert, Platform } from "react-native";

/**
 * The buttons that show when a notice is held down, in the language of the app.
 * They open the app: iOS does not tell an app that is closed about a button that
 * leaves it closed, and an answer must never be lost without a word. It has to be
 * said, since a button with any option at all otherwise leaves it closed.
 */
export async function setUpNotificationButtons() {
  if (Platform.OS === "web") return;
  await Notifications.setNotificationCategoryAsync(TODO_CATEGORY, [
    {
      identifier: DONE_ACTION,
      buttonTitle: translate("todo.markDone"),
      options: { opensAppToForeground: true },
    },
  ]);
  await Notifications.setNotificationCategoryAsync(REQUEST_CATEGORY, [
    {
      identifier: APPROVE_ACTION,
      buttonTitle: translate("custody.approve"),
      options: { opensAppToForeground: true, isAuthenticationRequired: true },
    },
    {
      identifier: DECLINE_ACTION,
      buttonTitle: translate("custody.reject"),
      options: {
        opensAppToForeground: true,
        isAuthenticationRequired: true,
        isDestructive: true,
      },
    },
  ]);
}

const refresh = (keys: string[]) => {
  for (const key of keys) void queryClient.invalidateQueries({ queryKey: [key] });
};

async function finishTodos(ids: string[], userId: string) {
  const before = (queryClient.getQueryData(todosQuery(userId).queryKey) ?? []).filter(({ id }) =>
    ids.includes(id),
  );
  const save = async (changes: Parameters<typeof updateTodos>[0]) => {
    await updateTodos(changes);
    refresh(["todos"]);
  };
  await save(ids.map((id) => ({ id, patch: { status: "done" } })));
  showToast(translate("todo.done"), {
    label: translate("common.undo"),
    onPress: () =>
      void save(
        ids.map((id) => ({
          id,
          patch: { status: before.find((todo) => todo.id === id)?.status ?? "open" },
        })),
      ).catch(() => Alert.alert(translate("common.saveFailed"), translate("common.tryAgain"))),
  });
}

/** Does what the button said. False when it could not, so that the page is opened instead. */
export async function answerNotification(
  answer: NotificationAnswer,
  userId: string,
): Promise<boolean> {
  try {
    if (answer.kind === "todosDone") {
      await finishTodos(answer.ids, userId);
      return true;
    }
    // One answer is for the whole request: the database answers its other rows.
    await decideOverrideRequests([answer.id], answer.decision);
    refresh(["custodyOverrideRequests", "answeredRequests", "familyCalendar"]);
    showToast(translate(answer.decision === "approved" ? "inbox.yes" : "inbox.no"));
    return true;
  } catch (error) {
    console.warn("[push] could not answer from the notice:", error);
    if (error instanceof AlreadyDecidedError) {
      refresh(["custodyOverrideRequests", "answeredRequests"]);
      showToast(translate("inbox.alreadyAnswered"));
    } else {
      Alert.alert(translate("common.saveFailed"), translate("common.tryAgain"));
    }
    return false;
  }
}
