import { alertFailed } from "@/lib/alertNotSaved";
import { PageTip } from "@/components/PageTip";
import { ChatRow } from "@/components/chat/ChatRow";
import { useEnsurePro } from "@/hooks/useEnsurePro";
import { useOpenChat } from "@/hooks/useOpenChat";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useFriendRequests, useFriends } from "@/hooks/queries/useFriendships";
import { useConversations, useCreateConversation } from "@/hooks/queries/useConversations";
import { useMarkAllMessagesRead } from "@/hooks/queries/useMessages";
import { usePinnedChats, useSetChatPinned } from "@/hooks/queries/usePinnedChats";
import { chatFilters, isGroupChat, listChats, type ChatFilter } from "@/lib/chat/chatList";
import { moreGroupsNeedPro } from "@/lib/chat/mainChat";
import { supabase } from "@/lib/supabase";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
  RowGroup,
  SkeletonRow,
  showToast,
} from "../../../components/ui";

const NO_IDS: string[] = [];

const FILTER_LABELS = {
  all: "messages.filterAll",
  unread: "messages.filterUnread",
  main: "messages.filterMain",
  others: "messages.filterOthers",
} as const;

export default function FriendshipsScreen() {
  const { colors, spacing, radius } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;

  const {
    data: conversations = [],
    isLoading: loadingConversations,
    isError: conversationsFailed,
    refetch: refetchConversations,
  } = useConversations(userId);
  const {
    data: friends = [],
    isLoading: loadingFriends,
    refetch: refetchFriends,
  } = useFriends(userId);
  const { data: requests = [], refetch: refetchRequests } = useFriendRequests(userId);

  const createConversation = useCreateConversation(userId);
  const { chats, mainChatWith, go, openConversation, openMain, explainFailure, isOpening } =
    useOpenChat(userId);
  const ensurePro = useEnsurePro();
  const markAllRead = useMarkAllMessagesRead(userId);
  const hasUnread = conversations.some(
    (conversation) => (conversation.unread_count ?? 0) > 0,
  );
  const { data: pinnedIds = NO_IDS } = usePinnedChats(userId);
  const setPinned = useSetChatPinned(userId);
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [chatTitle, setChatTitle] = useState("");

  const loading = loadingConversations || loadingFriends;

  useEffect(() => {
    if (!userId) return;
    const instanceId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;

    const channel = supabase
      .channel(`messages_home_${instanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        queryClient.invalidateQueries({ queryKey: ["friends", userId] });
        queryClient.invalidateQueries({ queryKey: ["friendRequests", userId] });
        queryClient.invalidateQueries({ queryKey: ["sentRequests", userId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
        queryClient.invalidateQueries({ queryKey: ["friends", userId] });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["conversations", userId] });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  // Whoever has come to share a child since last time is there at once.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({ queryKey: ["friends", userId], type: "active", stale: true });
    }, [queryClient, userId]),
  );

  const pull = usePullToRefresh(() =>
    Promise.all([refetchConversations(), refetchFriends(), refetchRequests()]),
  );

  const openPeople = () => router.push("/friends/people");

  const openNewChat = () => {
    setSelectedFriendIds([]);
    setChatTitle("");
    setNewChatOpen(true);
  };

  const toggleFriendSelection = (friendId: string) => {
    setSelectedFriendIds((current) =>
      current.includes(friendId)
        ? current.filter((id) => id !== friendId)
        : [...current, friendId],
    );
  };

  const handleCreateConversation = () => {
    if (!userId || selectedFriendIds.length === 0) return;
    const isDirect = selectedFriendIds.length === 1;
    if (
      !isDirect &&
      moreGroupsNeedPro(conversations, userId) &&
      !ensurePro("groups")
    ) {
      return;
    }
    const otherFriend = isDirect
      ? friends.find((friend) => friend.user_id === selectedFriendIds[0])
      : undefined;
    if (otherFriend && !chatTitle.trim()) {
      openMain(otherFriend, () => setNewChatOpen(false));
      return;
    }
    createConversation.mutate(
      {
        participantIds: [userId, ...selectedFriendIds],
        title: chatTitle.trim() || undefined,
      },
      {
        onSuccess: (conversationId) => {
          setNewChatOpen(false);
          go({
            conversationId,
            friendId: isDirect ? selectedFriendIds[0] : "",
            friendName: isDirect ? (otherFriend?.display_name ?? "") : "",
            title: chatTitle.trim() || undefined,
          });
        },
        onError: (error) =>
          explainFailure(
            error,
            friends.filter(({ user_id }) => selectedFriendIds.includes(user_id)),
          ),
      },
    );
  };


  const filters = useMemo(() => chatFilters(chats, userId ?? ""), [chats, userId]);
  // The last of them can be gone while its button was chosen.
  const shownFilter = filters.includes(filter) ? filter : "all";
  const shownChats = useMemo(
    () => listChats(chats, shownFilter, userId ?? "", pinnedIds),
    [chats, shownFilter, userId, pinnedIds],
  );
  const unreadChats = chats.filter((chat) => (chat.unread_count ?? 0) > 0).length;
  // Friends always have a main chat to tap, also before the first message.
  const friendsToShow =
    shownFilter === "all" || shownFilter === "main"
      ? friends.filter((friend) => !mainChatWith(friend.user_id))
      : [];

  const chatRow = (chat: (typeof chats)[number], pinned = false) => (
    <ChatRow
      key={chat.id}
      chat={chat}
      pinned={pinned}
      // Named after its topic, so it also says who it is with.
      detail={
        isGroupChat(chat)
          ? t("messages.group")
          : chat.participant_ids.length !== 2 ||
              mainChatWith(chat.other_participant_id ?? "")?.id === chat.id
            ? undefined
            : chat.title
              ? chat.other_participant_name
              : t("messages.extraChat")
      }
      onPress={() => openConversation(chat)}
      onTogglePin={() =>
        setPinned.mutate(
          { conversationId: chat.id, pinned: !pinned },
          {
            onSuccess: () => showToast(t(pinned ? "messages.chatUnpinned" : "messages.chatPinned")),
            onError: () => alertFailed(t("chat.pinFailed")),
          },
        )
      }
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("messages.title")}
        large
        right={
          <>
            <IconButton
              icon="people-outline"
              label={
                requests.length > 0
                  ? `${t("messages.friends")}, ${t("messages.requests")}: ${requests.length}`
                  : t("messages.friends")
              }
              badge={requests.length}
              onPress={openPeople}
            />
            <IconButton
              icon="create-outline"
              label={t("messages.newChat")}
              onPress={() => openNewChat()}
              filled
            />
          </>
        }
      />

      <View style={{ paddingHorizontal: spacing.page, marginBottom: spacing.md }}>
        {/* Looks like a field, and opens the page where it is typed. */}
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t("messages.search")}
          onPress={() => router.push("/friends/search")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            minHeight: 44,
            paddingHorizontal: spacing.md,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name="search-outline" size={18} color={colors.inkTertiary} />
          <AppText tone="muted">{t("messages.search")}</AppText>
        </Pressable>
      </View>

      {chats.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginBottom: spacing.md }}
          contentContainerStyle={{ paddingHorizontal: spacing.page, gap: spacing.sm }}
        >
          {filters.map((option) => (
            <Chip
              key={option}
              label={
                option === "unread" && unreadChats > 0
                  ? `${t(FILTER_LABELS[option])} ${unreadChats}`
                  : t(FILTER_LABELS[option])
              }
              selected={option === shownFilter}
              onPress={() => setFilter(option)}
            />
          ))}
        </ScrollView>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} tintColor={colors.primary} />
        }
      >
        {hasUnread ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("messages.markAllRead")}
            onPress={() => markAllRead.mutate()}
            style={{ alignSelf: "flex-end", padding: spacing.sm }}
          >
            <AppText variant="caption" tone="primary">
              {t("messages.markAllReadShort")}
            </AppText>
          </Pressable>
        ) : null}

        {loading ? (
          <View>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : conversationsFailed ? (
          <ErrorState
            title={t("messages.loadError")}
            onRetry={() => {
              refetchConversations();
              refetchFriends();
            }}
          />
        ) : conversations.length === 0 && friends.length === 0 ? (
          <EmptyState
            icon="chatbubble-ellipses-outline"
            title={t("messages.emptyTitle")}
            message={t("messages.emptyMessage")}
            actionLabel={t("messages.findSomeone")}
            onAction={openPeople}
          />
        ) : (
          <>
            <PageTip tip="messages" style={{ marginBottom: spacing.lg }} />
            {shownChats.length + friendsToShow.length > 0 ? (
              <RowGroup>
                {shownChats.map((chat) => chatRow(chat, pinnedIds.includes(chat.id)))}
                {friendsToShow.map((friend) => (
                  <ChatRow
                    key={friend.user_id}
                    friend={friend}
                    busy={isOpening}
                    onPress={() => openMain(friend)}
                  />
                ))}
              </RowGroup>
            ) : (
              <AppText tone="secondary" style={{ textAlign: "center", paddingVertical: spacing.xl }}>
                {t("messages.noUnread")}
              </AppText>
            )}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        title={t("messages.newChat")}
        subtitle={t("messages.newChatSubtitle")}
        footer={
          <Button
            label={t(
              selectedFriendIds.length > 1
                ? "messages.startGroup"
                : selectedFriendIds.length === 1 && !chatTitle.trim()
                  ? "messages.openMain"
                  : "messages.startChat",
            )}
            loading={createConversation.isPending || isOpening}
            disabled={selectedFriendIds.length === 0}
            onPress={handleCreateConversation}
          />
        }
      >
        <Field
          label={t("messages.chatName")}
          value={chatTitle}
          onChangeText={setChatTitle}
          placeholder={t("messages.chatNamePlaceholder")}
          hint={selectedFriendIds.length > 1 ? undefined : t("messages.nameHint")}
        />
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {t("messages.with")}
        </AppText>
        <View style={{ gap: spacing.sm }}>
          {friends.length === 0 ? (
            <Button
              label={t("messages.findSomeone")}
              icon="person-add-outline"
              variant="secondary"
              onPress={() => {
                setNewChatOpen(false);
                openPeople();
              }}
            />
          ) : null}
          {friends.map((friend) => {
            const selected = selectedFriendIds.includes(friend.user_id);
            return (
              <Pressable
                key={friend.user_id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => toggleFriendSelection(friend.user_id)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  padding: spacing.md,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.line,
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                }}
              >
                <Avatar uri={friend.avatar_url} name={friend.display_name} size={36} />
                <AppText variant="callout" style={{ flex: 1 }}>
                  {friend.display_name}
                </AppText>
                <Ionicons
                  name={selected ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={selected ? colors.primary : colors.inkTertiary}
                />
              </Pressable>
            );
          })}
        </View>
      </Sheet>

    </View>
  );
}
