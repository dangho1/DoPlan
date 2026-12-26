import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

interface SectionProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Section({ title, description, action, children, style }: SectionProps) {
  const { spacing } = useTheme();

  return (
    <View style={[{ marginBottom: spacing.xxl }, style]}>
      {title || action ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            // In line with the text of the page, inside the edge of the cards.
            paddingHorizontal: spacing.sm,
            marginBottom: spacing.sm,
          }}
        >
          {title ? <AppText variant="subhead">{title}</AppText> : <View />}
          {action}
        </View>
      ) : null}
      {description ? (
        <AppText variant="footnote" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.md }}>
          {description}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}
