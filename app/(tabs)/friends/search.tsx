import { goBack } from "@/lib/goBack";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { ChatRow } from "@/components/chat/ChatRow";
import { keepSideways } from "@/components/TodoSwipe";
import { AppText, Button, Field, RowGroup } from "@/components/ui";
import { resolveChatTheme } from "@/constants/ChatThemes";
import { useFriends } from "@/hooks/queries/useFriendships";
import { useRecentSearches, useRememberSearch } from "@/hooks/queries/useRecentSearches";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useOpenChat } from "@/hooks/useOpenChat";
import { useTheme } from "@/hooks/useTheme";
import { matchesSearch } from "@/lib/chat/chatSearch";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import React, { useDeferredValue, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SUGGESTIONS = 6;

/** Finds a chat or a person. Before anything is typed: the last ones, and suggestions. */
export default function ChatSearchScreen() {
  const { t } = useLanguage();
  const { colors, spacing, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const { data: friends = [] } = useFriends(user?.id);
  // Back from the chat leads to the list, not to a search that is over.
  const { chats, mainChatWith, openConversation, openMain, isOpening } = useOpenChat(user?.id, {
    replace: true,
  });
  const { data: recentIds = [] } = useRecentSearches(user?.id);
  const remember = useRememberSearch(user?.id);
  const [typed, setTyped] = useState("");
  // The list may come a moment after, so that no letter is lost when typing fast.
  const query = useDeferredValue(typed).trim();

  // Friends without a chat yet are there by their own id.
  const all = [
    ...chats.map((chat) => {
      const other = friends.find(({ user_id }) => user_id === chat.other_participant_id);
      return {
        id: chat.id,
        chat,
        friend: undefined,
        name: chat.title || chat.other_participant_name || t("chat.title"),
        names: [chat.title, chat.other_participant_name, other?.first_name, other?.username],
        open: () => openConversation(chat),
      };
    }),
    ...friends
      .filter((friend) => !mainChatWith(friend.user_id))
      .map((friend) => ({
        id: friend.user_id,
        chat: undefined,
        friend,
        name: friend.display_name,
        names: [friend.display_name, friend.first_name, friend.username],
        open: () => openMain(friend),
      })),
  ];
  type Found = (typeof all)[number];

  const recent = recentIds.flatMap((id) => all.find((item) => item.id === id) ?? []);
  const found = query
    ? all.filter(({ names }) => matchesSearch(query, names))
    : all.filter(({ id }) => !recentIds.includes(id)).slice(0, SUGGESTIONS);

  const open = (item: Found) => {
    remember.mutate(item.id);
    item.open();
  };

  const heading = (text: string) => (
    <AppText
      variant="label"
      tone="secondary"
      accessibilityRole="header"
      style={{ flex: 1, paddingHorizontal: spacing.sm }}
    >
      {text}
    </AppText>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.xs,
          paddingRight: spacing.page,
          paddingVertical: spacing.sm,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.goBack")}
          onPress={() => goBack("/(tabs)/friends")}
          hitSlop={8}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
        <Field
          value={typed}
          onChangeText={setTyped}
          placeholder={t("messages.search")}
          accessibilityLabel={t("messages.search")}
          icon="search-outline"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearable
          containerStyle={{ flex: 1, marginBottom: 0 }}
        />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingTop: spacing.sm,
          paddingBottom: tabBarHeight + 24,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {!query && recent.length > 0 ? (
          <View style={{ marginBottom: spacing.lg }}>
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.sm }}>
              {heading(t("messages.recentSearches"))}
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => remember.mutate(null)}
                style={{ paddingHorizontal: spacing.sm }}
              >
                <AppText variant="label" tone="primary">
                  {t("common.clear")}
                </AppText>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              onTouchStart={keepSideways}
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.xs }}
            >
              {recent.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("messages.chatWith", { name: item.name })}
                  disabled={isOpening}
                  onPress={() => open(item)}
                  style={({ pressed }) => ({
                    width: 76,
                    alignItems: "center",
                    gap: 6,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <ChatAvatar
                    path={item.chat?.avatar_path ?? null}
                    fallbackUri={item.chat?.other_participant_avatar ?? item.friend?.avatar_url}
                    name={item.name}
                    size={56}
                    color={resolveChatTheme(item.chat?.theme, isDark)?.bubble}
                  />
                  <AppText variant="caption" numberOfLines={2} style={{ textAlign: "center" }}>
                    {item.name}
                  </AppText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {found.length > 0 ? (
          <>
            {query ? null : (
              <View style={{ flexDirection: "row", marginBottom: spacing.sm }}>
                {heading(t("messages.suggestions"))}
              </View>
            )}
            <RowGroup>
              {found.map((item) => (
                <ChatRow
                  key={item.id}
                  chat={item.chat}
                  friend={item.friend}
                  detail={item.chat?.title ? item.chat.other_participant_name : undefined}
                  busy={isOpening}
                  onPress={() => open(item)}
                />
              ))}
            </RowGroup>
          </>
        ) : query ? (
          <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
            {t("messages.noChatMatch", { query })}
          </AppText>
        ) : null}

        {query ? (
          <Button
            label={t("messages.findNew", { query })}
            icon="person-add-outline"
            variant="secondary"
            style={{ marginTop: spacing.md }}
            onPress={() => router.replace({ pathname: "/friends/people", params: { query } })}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
