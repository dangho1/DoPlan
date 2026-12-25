import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { COMPOSER_EMOJIS } from "@/lib/chat/composer";
import React from "react";
import { Pressable, View } from "react-native";

const COLUMNS = 8;

/** Smileys in place of the keyboard. */
export function EmojiPanel({
  onPick,
  background,
}: {
  onPick: (emoji: string) => void;
  background?: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        paddingHorizontal: spacing.md,
        paddingTop: spacing.sm,
        paddingBottom: spacing.xl,
        maxWidth: 760,
        width: "100%",
        alignSelf: "center",
        backgroundColor: background ?? colors.canvas,
      }}
    >
      {COMPOSER_EMOJIS.map((emoji) => (
        <Pressable
          key={emoji}
          accessibilityRole="button"
          accessibilityLabel={emoji}
          onPress={() => onPick(emoji)}
          style={({ pressed }) => ({
            width: `${100 / COLUMNS}%`,
            height: 46,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.5 : 1,
          })}
        >
          <AppText maxFontSizeMultiplier={1} style={{ fontSize: 28, lineHeight: 36 }}>
            {emoji}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
