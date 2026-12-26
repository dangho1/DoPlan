import { DEPARTURE_TEXT } from "@/lib/chat/departures";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { AppText } from "@/components/ui";
import { resolveChatTheme } from "@/constants/ChatThemes";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import type { ConversationWithDetails, FriendWithMessages } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";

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

/** A chat in the list, or a friend whose main chat has not been started yet. */
export function ChatRow({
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
  const { colors, spacing, isDark } = useTheme();
  const { t } = useLanguage();
  const name =
    chat?.title || chat?.other_participant_name || friend?.display_name || t("chat.title");
  const unread = chat?.unread_count ?? 0;
  const departure = chat?.last_departure;
  const preview = !chat
    ? t("messages.writeFirst")
    : departure
      ? t(DEPARTURE_TEXT[departure.kind], {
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
