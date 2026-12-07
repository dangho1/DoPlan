import { useTheme } from "@/hooks/useTheme";
import React from "react";
import { View } from "react-native";
import { AppText } from "../ui";

type QuotedMessageProps = {
  /** Display name of the person who wrote the quoted message. */
  label: string;
  /** Text (or attachment name) preview. */
  text: string;
  /** True when the reply is one of your own bubbles. */
  mine: boolean;
  /** Text colour that is readable on your bubble. */
  onBubbleColor: string;
  /** The quoted message is no longer loaded or was deleted. */
  missing?: boolean;
};

/**
 * The small quote that sits above a reply (DOP-152), mirroring the iMessage
 * reply preview.
 */
export function QuotedMessage({
  label,
  text,
  mine,
  onBubbleColor,
  missing = false,
}: QuotedMessageProps) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        borderLeftWidth: 3,
        borderLeftColor: mine ? onBubbleColor : colors.primary,
        backgroundColor: mine ? "rgba(255,255,255,0.16)" : colors.surfaceSunken,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 5,
        marginBottom: 6,
      }}
    >
      <AppText
        variant="caption"
        weight="600"
        numberOfLines={1}
        style={{
          color: mine ? onBubbleColor : colors.primary,
          opacity: 0.95,
        }}
      >
        {label}
      </AppText>
      <AppText
        variant="caption"
        numberOfLines={2}
        style={{
          color: mine ? onBubbleColor : colors.inkSecondary,
          opacity: missing ? 0.6 : 0.9,
        }}
      >
        {text}
      </AppText>
    </View>
  );
}
