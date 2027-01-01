import { alertFailed } from "@/lib/alertNotSaved";
import { useConversations, useOpenMainChat } from "@/hooks/queries/useConversations";
import { FriendshipExistsError, useSendFriendRequest } from "@/hooks/queries/useFriendships";
import { showToast } from "@/components/ui";
import { findMainChat } from "@/lib/chat/mainChat";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import type { ConversationWithDetails, FriendWithMessages } from "@/lib/types";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { Alert } from "react-native";

/** Every way into a chat. With `replace` the page left behind is not returned to. */
export function useOpenChat(userId: string | undefined, { replace = false } = {}) {
  const { t } = useLanguage();
  const router = useRouter();
  const { data: conversations } = useConversations(userId);
  const openMainChat = useOpenMainChat(userId);
  const sendRequest = useSendFriendRequest(userId);
  const chats = useMemo(
    () => (conversations ?? []).map((chat) => ({ ...chat, id: chat.conversation_id })),
    [conversations],
  );
  const mainChatWith = (friendId: string) => findMainChat(chats, userId ?? "", friendId);

  const go = (params: {
    conversationId: string;
    friendId: string;
    friendName: string;
    title?: string;
  }) => router[replace ? "replace" : "push"]({ pathname: "/(tabs)/friends/[conversationId]", params });

  const openConversation = (chat: ConversationWithDetails) =>
    go({
      conversationId: chat.conversation_id,
      friendId: chat.other_participant_id || "",
      friendName: chat.other_participant_name || "",
      title: chat.title || "",
    });

  /**
   * Says why a chat could not be started. Until family_chat.sql has been run the
   * database wants a yes also from whoever shares a child, so they can be asked.
   */
  const explainFailure = (error: Error, people: FriendWithMessages[]) => {
    const person = people.find(({ friendship_id }) => !friendship_id);
    if (!person || !error.message.includes("only start chats")) {
      alertFailed(t("messages.startFailed"));
      return;
    }
    Alert.alert(t("messages.askTitle", { name: person.display_name }), t("messages.askBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("messages.askSend"),
        onPress: () =>
          sendRequest.mutate(person.user_id, {
            onSuccess: () => showToast(t("messages.askSent")),
            onError: (failure) =>
              Alert.alert(
                t(
                  failure instanceof FriendshipExistsError
                    ? "messages.alreadyRequested"
                    : "messages.requestFailed",
                ),
              ),
          }),
      },
    ]);
  };

  /** One tap to the chat that is always there between two people. */
  const openMain = (friend: FriendWithMessages, onOpened?: () => void) => {
    const existing = mainChatWith(friend.user_id);
    if (existing) {
      onOpened?.();
      openConversation(existing);
      return;
    }
    if (!userId || openMainChat.isPending) return;
    // Said at once, instead of after a few tries.
    if (isOffline()) return alertFailed(t("messages.startFailed"));
    openMainChat.mutate(friend.user_id, {
      onSuccess: (conversationId) => {
        onOpened?.();
        go({ conversationId, friendId: friend.user_id, friendName: friend.display_name });
      },
      onError: (error) => explainFailure(error, [friend]),
    });
  };

  return {
    chats,
    mainChatWith,
    go,
    openConversation,
    openMain,
    explainFailure,
    isOpening: openMainChat.isPending,
  };
}
