import { AppText, Avatar, Button, EmptyState, Field, RowGroup, ScreenHeader } from "@/components/ui";
import {
  FriendshipExistsError,
  useAcceptFriendRequest,
  useCancelSentRequest,
  useDenyFriendRequest,
  useFriendRequests,
  useFriends,
  useRemoveFriend,
  useSendFriendRequest,
  useSentRequests,
} from "@/hooks/queries/useFriendships";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useOpenChat } from "@/hooks/useOpenChat";
import { useTheme } from "@/hooks/useTheme";
import { alertNotSaved } from "@/lib/alertNotSaved";
import { matchesSearch } from "@/lib/chat/chatSearch";
import { APP_STORE_URL } from "@/lib/appLinks";
import { useLanguage } from "@/lib/i18n";
import { findPerson } from "@/lib/profileSearch";
import type { FriendWithMessages, UserSearchResult } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Everyone you can write to: who asks to be added, who already is, and finding someone new. */
export default function PeopleScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const params = useLocalSearchParams<{ query?: string }>();
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const { data: friends = [], isLoading } = useFriends(userId);
  const { data: requests = [] } = useFriendRequests(userId);
  const { data: sentRequests = [] } = useSentRequests(userId);
  const { openMain, isOpening } = useOpenChat(userId);
  const sendFriendRequest = useSendFriendRequest(userId);
  const acceptRequest = useAcceptFriendRequest(userId);
  const denyRequest = useDenyFriendRequest(userId);
  const cancelRequest = useCancelSentRequest(userId);
  const removeFriend = useRemoveFriend(userId);

  const [searchQuery, setSearchQuery] = useState(params.query ?? "");
  /** Null until a search has been made for what is typed. */
  const [searchResults, setSearchResults] = useState<UserSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const query = searchQuery.trim();
  const visibleFriends = friends.filter((friend) =>
    matchesSearch(query, [friend.display_name, friend.first_name, friend.username]),
  );
  const friendIds = friends.map(({ user_id }) => user_id);
  const newPeople = searchResults?.filter(({ user_id }) => !friendIds.includes(user_id));

  const searchUsers = async () => {
    if (!query || !userId) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await findPerson(query, userId);
      setSearchResults(found ? [found] : []);
    } catch {
      setSearchError(t("messages.searchFailed"));
    } finally {
      setSearching(false);
    }
  };

  // Asked for on the search page already, so it is not asked for again here.
  const hasSearched = useRef(!params.query);
  useEffect(() => {
    if (hasSearched.current || !userId) return;
    hasSearched.current = true;
    void searchUsers();
  });

  const handleSendFriendRequest = (result: UserSearchResult) => {
    sendFriendRequest.mutate(result.user_id, {
      // It is then under those sent, further down.
      onSuccess: () => {
        setSearchQuery("");
        setSearchResults(null);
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
        onPress: () =>
          friend.friendship_id &&
          removeFriend.mutate(friend.friendship_id, { onError: alertNotSaved }),
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader title={t("messages.friends")} showBack backFallback="/friends" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
        }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <Field
          value={searchQuery}
          onChangeText={(value) => {
            setSearchQuery(value);
            setSearchResults(null);
            setSearchError(null);
          }}
          error={searchError}
          placeholder={t("messages.findPerson")}
          accessibilityLabel={t("messages.findPerson")}
          icon="search-outline"
          clearable
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={searchUsers}
          // Nobody has to add those they share a child with.
          hint={
            query || searchError
              ? undefined
              : t(friends.some((friend) => friend.is_family) ? "messages.addOthers" : "messages.addHow")
          }
          containerStyle={{ marginBottom: spacing.md }}
        />
        {query && !searchResults ? (
          <Button
            label={t("messages.findNew", { query })}
            icon="person-add-outline"
            variant="secondary"
            loading={searching}
            onPress={searchUsers}
            style={{ marginBottom: spacing.lg }}
          />
        ) : null}
        {newPeople ? (
          <View style={{ marginBottom: spacing.lg }}>
            {newPeople.length === 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
                {t("messages.noNewPeople", { query })}
              </AppText>
            ) : null}
            {searchResults?.length === 0 ? (
              <Button
                label={t("invite.tellAboutApp")}
                icon="share-outline"
                variant="secondary"
                onPress={() =>
                  void Share.share({ message: t("messages.tellMessage", { link: APP_STORE_URL }) }).catch(() => {})
                }
              />
            ) : null}
            <RowGroup>
              {newPeople.map((result) => (
                <View
                  key={result.user_id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    padding: spacing.md,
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
            </RowGroup>
          </View>
        ) : null}

        {requests.length > 0 ? (
          <View style={{ marginBottom: spacing.lg }}>
            <AppText variant="label" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
              {t("messages.requests")}
            </AppText>
            <RowGroup>
              {requests.map((request) => (
                <View
                  key={request.friendship_id}
                  style={{
                    padding: spacing.md,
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
                      onPress={() =>
                        denyRequest.mutate(request.friendship_id, { onError: alertNotSaved })
                      }
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ))}
            </RowGroup>
          </View>
        ) : null}

        {visibleFriends.length > 0 ? (
          <AppText variant="label" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
            {t("messages.yourFriends")}
          </AppText>
        ) : null}
        <RowGroup>
          {visibleFriends.map((friend) => (
            <Pressable
              key={friend.user_id}
              accessibilityRole="button"
              disabled={isOpening}
              onPress={() => openMain(friend)}
              // Whoever shares a child is there for as long as they do.
              onLongPress={friend.is_family ? undefined : () => confirmRemoveFriend(friend)}
              delayLongPress={500}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.md,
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
          ))}
        </RowGroup>

        {sentRequests.length > 0 ? (
          <>
            <AppText
              variant="label"
              tone="secondary"
              style={{
                paddingHorizontal: spacing.sm,
                marginTop: spacing.lg,
                marginBottom: spacing.sm,
              }}
            >
              {t("messages.sentTitle")}
            </AppText>
            <RowGroup>
              {sentRequests.map((request) => (
                <View
                  key={request.friendship_id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    padding: spacing.md,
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
                    onPress={() =>
                      cancelRequest.mutate(request.friendship_id, { onError: alertNotSaved })
                    }
                  />
                </View>
              ))}
            </RowGroup>
          </>
        ) : null}

        {!isLoading && !query && friends.length + requests.length + sentRequests.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={t("messages.noFriends")}
            message={t("messages.noFriendsMessage")}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
