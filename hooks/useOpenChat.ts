import { useConversations, useOpenMainChat } from "@/hooks/queries/useConversations";
import { findMainChat } from "@/lib/chat/mainChat";
import { useLanguage } from "@/lib/i18n";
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

  /** One tap to the chat that is always there between two people. */
  const openMain = (friend: FriendWithMessages, onOpened?: () => void) => {
    const existing = mainChatWith(friend.user_id);
    if (existing) {
      onOpened?.();
      openConversation(existing);
      return;
    }
    if (!userId || openMainChat.isPending) return;
    openMainChat.mutate(friend.user_id, {
      onSuccess: (conversationId) => {
        onOpened?.();
        go({ conversationId, friendId: friend.user_id, friendName: friend.display_name });
      },
      onError: () => Alert.alert(t("messages.startFailed"), t("common.tryAgain")),
    });
  };

  return { chats, mainChatWith, go, openConversation, openMain, isOpening: openMainChat.isPending };
}
