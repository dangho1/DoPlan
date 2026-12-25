import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { resolveChatTheme } from "@/constants/ChatThemes";
import {
  useAcceptFriendRequest,
  useCancelSentRequest,
  useDenyFriendRequest,
  useFriendRequests,
  useFriends,
  useRemoveFriend,
  useSendFriendRequest,
  useSentRequests,
  FriendshipExistsError,
} from "@/hooks/queries/useFriendships";
import { useConversations, useCreateConversation, useOpenMainChat } from "@/hooks/queries/useConversations";
import { useMarkAllMessagesRead } from "@/hooks/queries/useMessages";
import { usePinnedChats, useSetChatPinned } from "@/hooks/queries/usePinnedChats";
import type {
  ConversationWithDetails,
  FriendRequest,
  FriendWithMessages,
  UserSearchResult,
} from "@/lib/types";
import { findMainChat, splitChats } from "@/lib/chat/mainChat";
import { supabase } from "@/lib/supabase";
import { searchProfiles } from "@/lib/profileSearch";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  ScreenHeader,
  Segmented,
  Sheet,
  SkeletonRow,
  showToast,
} from "../../../components/ui";

const NO_IDS: string[] = [];

type Mode = "chats" | "requests" | "friends";

const formatWhen = (iso?: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString(getLocale(), { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString(getLocale(), { month: "short", day: "numeric" });
};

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
    isRefetching: refetchingConversations,
  } = useConversations(userId);
  const {
    data: friends = [],
    isLoading: loadingFriends,
    refetch: refetchFriends,
    isRefetching: refetchingFriends,
  } = useFriends(userId);
  const { data: requests = [], refetch: refetchRequests } = useFriendRequests(userId);
  const { data: sentRequests = [], refetch: refetchSent } = useSentRequests(userId);

  const createConversation = useCreateConversation(userId);
  const openMainChat = useOpenMainChat(userId);
  const markAllRead = useMarkAllMessagesRead(userId);
  const hasUnread = conversations.some(
    (conversation) => (conversation.unread_count ?? 0) > 0,
  );
  const sendFriendRequest = useSendFriendRequest(userId);
  const acceptRequest = useAcceptFriendRequest(userId);
  const denyRequest = useDenyFriendRequest(userId);
  const cancelRequest = useCancelSentRequest(userId);
  const removeFriend = useRemoveFriend(userId);

  const { data: pinnedIds = NO_IDS } = usePinnedChats(userId);
  const setPinned = useSetChatPinned(userId);
  const [mode, setMode] = useState<Mode>("chats");
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Text filter over the lists on this screen (DOP-160).
  const [listFilter, setListFilter] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [chatTitle, setChatTitle] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const refreshing = refetchingConversations || refetchingFriends;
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

  const onRefresh = async () => {
    await Promise.all([refetchConversations(), refetchFriends(), refetchRequests(), refetchSent()]);
  };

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

  // One tap to the chat that is always there between two people.
  const openMain = (friend: FriendWithMessages) => {
    const existing = mainChatWith(friend.user_id);
    if (existing) {
      setNewChatOpen(false);
      openConversation(existing);
      return;
    }
    if (!userId || openMainChat.isPending) return;
    openMainChat.mutate(friend.user_id, {
      onSuccess: (conversationId) => {
        setNewChatOpen(false);
        router.push({
          pathname: "/(tabs)/friends/[conversationId]",
          params: { conversationId, friendId: friend.user_id, friendName: friend.display_name },
        });
      },
      onError: () => Alert.alert(t("messages.startFailed"), t("common.tryAgain")),
    });
  };

  const handleCreateConversation = () => {
    if (!userId || selectedFriendIds.length === 0) return;
    const isDirect = selectedFriendIds.length === 1;
    const otherFriend = isDirect
      ? friends.find((friend) => friend.user_id === selectedFriendIds[0])
      : undefined;
    if (otherFriend && !chatTitle.trim()) {
      openMain(otherFriend);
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
          router.push({
            pathname: "/(tabs)/friends/[conversationId]",
            params: {
              conversationId,
              friendId: isDirect ? selectedFriendIds[0] : "",
              friendName: isDirect ? (otherFriend?.display_name ?? "") : "",
              title: chatTitle.trim() || undefined,
            },
          });
        },
        onError: () => Alert.alert(t("messages.startFailed"), t("common.tryAgain")),
      },
    );
  };

  const openConversation = (conversation: ConversationWithDetails) => {
    router.push({
      pathname: "/(tabs)/friends/[conversationId]",
      params: {
        conversationId: conversation.conversation_id,
        friendId: conversation.other_participant_id || "",
        friendName: conversation.other_participant_name || "",
        title: conversation.title || "",
      },
    });
  };

  const searchUsers = async () => {
    if (!searchQuery.trim() || !userId) return;
    setSearching(true);
    setSearchError(null);

    try {
      const results = await searchProfiles(searchQuery, userId);
      setSearchResults(results);
    } catch {
      setSearchError(t("messages.searchFailed"));
    } finally {
      setSearching(false);
    }
  };

  const handleSendFriendRequest = (result: UserSearchResult) => {
    sendFriendRequest.mutate(result.user_id, {
      onSuccess: () => {
        setSearchOpen(false);
        setSearchQuery("");
        setSearchResults([]);
        setMode("requests");
      },
      onError: (error) =>
        setSearchError(
          error instanceof FriendshipExistsError && error.status === "accepted"
            ? t("messages.alreadyFriends")
            : error instanceof FriendshipExistsError && error.status === "pending"
              ? t("messages.alreadyRequested")
              : t("messages.requestFailed"),
        ),
    });
  };

  const confirmRemoveFriend = (friend: FriendWithMessages) => {
    Alert.alert(t("messages.removeTitle"), t("messages.removeBody", { name: friend.display_name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("messages.remove"),
        style: "destructive",
        onPress: () => removeFriend.mutate(friend.friendship_id),
      },
    ]);
  };

  const requestsCount = requests.length + sentRequests.length;

  // DOP-160: one search field filters whatever list the tab is showing.
  const filterNeedle = listFilter.trim().toLowerCase();
  const visibleConversations = useMemo(
    () =>
      !filterNeedle
        ? conversations
        : conversations.filter((conversation) =>
            [conversation.title, conversation.other_participant_name]
              .filter(Boolean)
              .some((value) => value!.toLowerCase().includes(filterNeedle)),
          ),
    [conversations, filterNeedle],
  );
  const chats = useMemo(
    () => conversations.map((chat) => ({ ...chat, id: chat.conversation_id })),
    [conversations],
  );
  const mainChatWith = (friendId: string) => findMainChat(chats, userId ?? "", friendId);
  const {
    pinned: pinnedChats,
    main: mainChats,
    others: otherChats,
  } = useMemo(() => splitChats(chats, userId ?? "", pinnedIds), [chats, userId, pinnedIds]);
  const visibleIds = new Set(visibleConversations.map((chat) => chat.conversation_id));
  const visiblePinned = pinnedChats.filter((chat) => visibleIds.has(chat.conversation_id));
  const visibleMain = mainChats.filter((chat) => visibleIds.has(chat.conversation_id));
  const visibleOthers = otherChats.filter((chat) => visibleIds.has(chat.conversation_id));
  const visibleFriends = useMemo(
    () =>
      !filterNeedle
        ? friends
        : friends.filter((friend) =>
            [friend.display_name, friend.username]
              .filter(Boolean)
              .some((value) => value!.toLowerCase().includes(filterNeedle)),
          ),
    [friends, filterNeedle],
  );
  // Friends always have a main chat to tap, also before the first message.
  const friendsWithoutMain = visibleFriends.filter(
    (friend) => !mainChatWith(friend.user_id),
  );
  const matchesFilter = (name?: string | null, username?: string | null) =>
    !filterNeedle ||
    [name, username]
      .filter(Boolean)
      .some((value) => value!.toLowerCase().includes(filterNeedle));
  const visibleRequests = requests.filter((request) =>
    matchesFilter(request.display_name, request.username),
  );
  const visibleSentRequests = sentRequests.filter((request) =>
    matchesFilter(request.display_name, request.username),
  );

  const chatRow = (chat: (typeof chats)[number], pinned = false) => (
    <ChatRow
      key={chat.id}
      chat={chat}
      pinned={pinned}
      // Named after its topic, so it also says who it is with.
      detail={
        chat.participant_ids.length !== 2 ||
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
            onError: () => Alert.alert(t("chat.pinFailed"), t("common.tryAgain")),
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
              icon="person-add-outline"
              label={t("messages.addPerson")}
              onPress={() => setSearchOpen(true)}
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

      <View style={{ paddingHorizontal: spacing.page, marginBottom: spacing.lg }}>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "chats", label: t("messages.chats"), count: conversations.length },
            { value: "requests", label: t("messages.requests"), count: requestsCount },
            { value: "friends", label: t("messages.friends"), count: friends.length },
          ]}
        />
      </View>

      <View style={{ paddingHorizontal: spacing.page, marginBottom: spacing.md }}>
        <Field
          label=""
          value={listFilter}
          onChangeText={setListFilter}
          placeholder={t("messages.search")}
          icon="search-outline"
          autoCapitalize="none"
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {mode === "chats" && hasUnread ? (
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
        ) : mode === "chats" && conversationsFailed ? (
          <ErrorState
            title={t("messages.loadError")}
            onRetry={() => {
              refetchConversations();
              refetchFriends();
            }}
          />
        ) : mode === "chats" ? (
          conversations.length === 0 && friends.length === 0 ? (
            <EmptyState
              icon="chatbubble-ellipses-outline"
              title={t("messages.emptyTitle")}
              message={t("messages.emptyMessage")}
              actionLabel={t("messages.findSomeone")}
              onAction={() => setSearchOpen(true)}
            />
          ) : visibleConversations.length === 0 && friendsWithoutMain.length === 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
              {t("messages.noChatMatch", { query: listFilter.trim() })}
            </AppText>
          ) : (
            <>
              {visiblePinned.length > 0 ? (
                <View style={{ marginBottom: spacing.md }}>
                  <AppText variant="label" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
                    {t("messages.pinnedChats")}
                  </AppText>
                  {visiblePinned.map((chat) => chatRow(chat, true))}
                </View>
              ) : null}
              {visibleMain.length + friendsWithoutMain.length > 0 ? (
                <AppText variant="label" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
                  {t("messages.mainChats")}
                </AppText>
              ) : null}
              {visibleMain.map((chat) => chatRow(chat))}
              {friendsWithoutMain.map((friend) => (
                <ChatRow
                  key={friend.user_id}
                  friend={friend}
                  busy={openMainChat.isPending}
                  onPress={() => openMain(friend)}
                />
              ))}
              {visibleOthers.length > 0 ? (
                <AppText
                  variant="label"
                  tone="secondary"
                  style={{ paddingHorizontal: spacing.sm, marginTop: spacing.md, marginBottom: spacing.sm }}
                >
                  {t("messages.otherChats")}
                </AppText>
              ) : null}
              {visibleOthers.map((chat) => chatRow(chat))}
            </>
          )
        ) : mode === "requests" ? (
          <>
            {requests.length === 0 && sentRequests.length === 0 ? (
              <EmptyState
                icon="mail-open-outline"
                title={t("messages.noRequests")}
                message={t("messages.noRequestsMessage")}
                actionLabel={t("messages.findSomeone")}
                onAction={() => setSearchOpen(true)}
              />
            ) : null}

            {filterNeedle &&
            visibleRequests.length === 0 &&
            visibleSentRequests.length === 0 &&
            requestsCount > 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
                {t("messages.noRequestMatch", { query: listFilter.trim() })}
              </AppText>
            ) : null}

            {requests.length > 0 ? (
              <>
                <AppText variant="subhead" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.md }}>
                  {t("messages.received")}
                </AppText>
                {visibleRequests.map((request: FriendRequest) => (
                  <View
                    key={request.friendship_id}
                    style={{
                      padding: spacing.lg,
                      marginBottom: spacing.sm,
                      borderRadius: radius.lg,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.line,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                      <Avatar name={request.display_name} size={44} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="callout" weight="600">
                          {request.display_name}
                        </AppText>
                        <AppText variant="caption" tone="secondary" numberOfLines={1}>
                          {request.username ? `@${request.username}` : t("messages.member")}
                        </AppText>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
                      <Button
                        label={t("messages.accept")}
                        size="sm"
                        onPress={() =>
                          acceptRequest.mutate(request.friendship_id, {
                            onError: () => Alert.alert(t("messages.acceptFailed"), t("common.tryAgain")),
                          })
                        }
                        style={{ flex: 1 }}
                      />
                      <Button
                        label={t("messages.decline")}
                        size="sm"
                        variant="ghost"
                        onPress={() => denyRequest.mutate(request.friendship_id)}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                ))}
              </>
            ) : null}

            {sentRequests.length > 0 ? (
              <>
                <AppText
                  variant="subhead"
                  style={{
                    paddingHorizontal: spacing.sm,
                    marginTop: spacing.lg,
                    marginBottom: spacing.md,
                  }}
                >
                  {t("messages.sentTitle")}
                </AppText>
                {visibleSentRequests.map((request: FriendRequest) => (
                  <View
                    key={request.friendship_id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: spacing.md,
                      padding: spacing.lg,
                      marginBottom: spacing.sm,
                      borderRadius: radius.lg,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.line,
                    }}
                  >
                    <Avatar name={request.display_name} size={40} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="callout">{request.display_name}</AppText>
                      <AppText variant="caption" tone="secondary">
                        {t("messages.waiting")}
                      </AppText>
                    </View>
                    <Button
                      label={t("common.cancel")}
                      size="sm"
                      variant="ghost"
                      onPress={() => cancelRequest.mutate(request.friendship_id)}
                    />
                  </View>
                ))}
              </>
            ) : null}
          </>
        ) : friends.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={t("messages.noFriends")}
            message={t("messages.noFriendsMessage")}
            actionLabel={t("messages.findSomeone")}
            onAction={() => setSearchOpen(true)}
          />
        ) : visibleFriends.length === 0 ? (
          <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
            {t("messages.noPeopleMatch", { query: listFilter.trim() })}
          </AppText>
        ) : (
          visibleFriends.map((friend) => (
            <Pressable
              key={friend.user_id}
              accessibilityRole="button"
              disabled={openMainChat.isPending}
              onPress={() => openMain(friend)}
              onLongPress={() => confirmRemoveFriend(friend)}
              delayLongPress={500}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
                marginBottom: spacing.sm,
                borderRadius: radius.lg,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.line,
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <Avatar uri={friend.avatar_url} name={friend.display_name} size={44} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {friend.display_name}
                </AppText>
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {friend.username ? `@${friend.username}` : t("messages.member")}
                </AppText>
              </View>
              <Ionicons name="chatbubble-outline" size={20} color={colors.primary} />
            </Pressable>
          ))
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
            loading={createConversation.isPending || openMainChat.isPending}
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

      <Sheet
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        title={t("messages.addPerson")}
        subtitle={t("messages.addPersonSubtitle")}
        footer={<Button label={t("messages.searchButton")} loading={searching} onPress={searchUsers} />}
      >
        <Field
          label={t("messages.nameOrEmail")}
          value={searchQuery}
          onChangeText={(value) => {
            setSearchQuery(value);
            setSearchError(null);
          }}
          error={searchError}
          placeholder={t("messages.searchPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          returnKeyType="search"
          onSubmitEditing={searchUsers}
        />

        {searchResults.map((result) => (
          <View
            key={result.user_id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              paddingVertical: spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <Avatar uri={result.avatar_url} name={result.display_name} size={40} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{result.display_name}</AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {result.username ? `@${result.username}` : t("messages.member")}
              </AppText>
            </View>
            <Button
              label={t("messages.add")}
              size="sm"
              variant="secondary"
              loading={sendFriendRequest.isPending}
              onPress={() => handleSendFriendRequest(result)}
            />
          </View>
        ))}

        {!searching && searchResults.length === 0 ? (
          <AppText variant="footnote" tone="muted" style={{ marginTop: spacing.md }}>
            {t("messages.searchHint")}
          </AppText>
        ) : null}
      </Sheet>
    </View>
  );
}

/** A chat in the list, or a friend whose main chat has not been started yet. */
function ChatRow({
  chat,
  friend,
  detail,
  busy = false,
  pinned = false,
  onPress,
  onTogglePin,
}: {
  chat?: ConversationWithDetails;
  friend?: FriendWithMessages;
  detail?: string;
  busy?: boolean;
  pinned?: boolean;
  onPress: () => void;
  /** Holding the row pins the chat, or takes it down again. */
  onTogglePin?: () => void;
}) {
  const { colors, spacing, radius, isDark } = useTheme();
  const { t } = useLanguage();
  const name =
    chat?.title || chat?.other_participant_name || friend?.display_name || t("chat.title");
  const unread = chat?.unread_count ?? 0;
  const departure = chat?.last_departure;
  const preview = !chat
    ? t("messages.writeFirst")
    : departure
      ? t(departure.kind === "removed" ? "chat.wasRemoved" : "chat.hasLeft", {
          name: departure.name ?? t("chat.unknown"),
        })
      : chat.last_message?.trim() ||
        t(
          chat.last_message_deleted
            ? "chat.deletedPreview"
            : chat.last_message_id
              ? "chat.attachment"
              : "chat.noMessages",
        );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t("messages.chatWith", { name }), detail].filter(Boolean).join(", ")}
      accessibilityHint={onTogglePin && t(pinned ? "messages.unpinHint" : "messages.pinHint")}
      accessibilityActions={
        onTogglePin && [{ name: "pin", label: t(pinned ? "chat.unpin" : "chat.pin") }]
      }
      onAccessibilityAction={onTogglePin}
      disabled={busy}
      onPress={onPress}
      onLongPress={onTogglePin}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.md,
        marginBottom: spacing.sm,
        borderRadius: radius.lg,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.line,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <ChatAvatar
        path={chat?.avatar_path ?? null}
        fallbackUri={chat ? chat.other_participant_avatar : friend?.avatar_url}
        name={name}
        size={44}
        color={resolveChatTheme(chat?.theme, isDark)?.bubble}
      />
      <View style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <AppText
            variant="callout"
            weight={unread > 0 ? "700" : "600"}
            numberOfLines={1}
            style={{ flex: 1 }}
          >
            {name}
            {detail ? (
              <AppText variant="footnote" tone="secondary">
                {` · ${detail}`}
              </AppText>
            ) : null}
          </AppText>
          {pinned ? <Ionicons name="pin" size={15} color={colors.inkTertiary} /> : null}
          <AppText variant="caption" tone="muted">
            {formatWhen(chat?.last_message_time)}
          </AppText>
        </View>
        <AppText
          variant="footnote"
          tone={unread > 0 ? "default" : "secondary"}
          numberOfLines={1}
          style={{ marginTop: 2 }}
        >
          {preview}
        </AppText>
      </View>
      {unread > 0 ? (
        <View
          style={{
            minWidth: 20,
            height: 20,
            borderRadius: 10,
            paddingHorizontal: 6,
            backgroundColor: colors.primary,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppText variant="caption" style={{ color: colors.onPrimary }}>
            {unread}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}
