import { AppText, Sheet } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import type { Message } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";

type PinnedMessagesProps = {
  /** Newest pin first. */
  messages: Message[];
  color: string;
  preview: (message: Message) => string;
  sender: (message: Message) => string;
  onOpen: (message: Message) => void;
  onUnpin: (message: Message) => void;
};

/** A slim row at the top of the chat. One tap goes to the message, or to a list. */
export function PinnedMessages({
  messages,
  color,
  preview,
  sender,
  onOpen,
  onUnpin,
}: PinnedMessagesProps) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const [listOpen, setListOpen] = useState(false);
  if (messages.length === 0) return null;

  const [newest] = messages;
  const several = messages.length > 1;
  const label = several
    ? t("chat.pinnedCount", { count: `${messages.length}` })
    : t("chat.pinnedMessage");

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${preview(newest)}`}
        onPress={() => (several ? setListOpen(true) : onOpen(newest))}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 44,
          paddingHorizontal: spacing.lg,
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Ionicons name="pin" size={18} color={color} />
        <AppText variant="footnote" numberOfLines={1} style={{ flex: 1 }}>
          {preview(newest)}
        </AppText>
        {several ? (
          <AppText variant="caption" tone="secondary">
            {label}
          </AppText>
        ) : null}
        <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
      </Pressable>

      <Sheet
        visible={listOpen && several}
        onClose={() => setListOpen(false)}
        title={t("chat.pinnedTitle")}
      >
        {messages.map((message) => (
          <View
            key={message.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setListOpen(false);
                onOpen(message);
              }}
              style={({ pressed }) => ({
                flex: 1,
                paddingVertical: spacing.md,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {sender(message)}
              </AppText>
              <AppText variant="callout" numberOfLines={2}>
                {preview(message)}
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t("chat.unpin")}: ${preview(message)}`}
              onPress={() => onUnpin(message)}
              hitSlop={8}
              style={{ padding: spacing.sm }}
            >
              <Ionicons name="close-circle" size={22} color={colors.inkTertiary} />
            </Pressable>
          </View>
        ))}
      </Sheet>
    </>
  );
}
