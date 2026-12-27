import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText } from "./AppText";

/** A few things to do, side by side on one low row. */
export function ChoiceRow({
  choices,
}: {
  choices: {
    key: string;
    icon: React.ComponentProps<typeof Ionicons>["name"];
    label: string;
    hint?: string;
    onPress: () => void;
  }[];
}) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, flexDirection: "row", gap: 6 }}>
      {choices.map(({ key, icon, label, hint, onPress }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={hint}
          onPress={onPress}
          style={({ pressed }) => ({
            // As wide as its own word needs, so a long one is not made smaller.
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: "auto",
            alignItems: "center",
            justifyContent: "center",
            gap: 2,
            minHeight: 48,
            paddingHorizontal: 4,
            paddingVertical: 4,
            borderRadius: radius.md,
            backgroundColor: colors.primarySoft,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name={icon} size={18} color={colors.primary} />
          <AppText
            variant="caption"
            weight="600"
            tone="primary"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
