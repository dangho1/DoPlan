import { useChildren } from "@/hooks/queries/useChildren";
import { useTheme } from "@/hooks/useTheme";
import React from "react";
import { View, type ViewStyle } from "react-native";
import { AppText } from "./ui";

/** Which children something is about, each with its colour from the calendar. */
export function ChildNames({
  userId,
  items,
  style,
}: {
  userId: string | undefined;
  items: readonly { id: string; name: string }[];
  style?: ViewStyle;
}) {
  const { colors, spacing } = useTheme();
  const { data: children } = useChildren(userId);

  return (
    <View style={[{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }, style]}>
      {items.map(({ id, name }) => (
        <View
          key={id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
          }}
        >
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: children?.find((child) => child.id === id)?.color ?? colors.primary,
            }}
          />
          <AppText variant="callout" weight="600">
            {name}
          </AppText>
        </View>
      ))}
    </View>
  );
}
