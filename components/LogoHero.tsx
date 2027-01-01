import { AppText, LogoMark } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import React from "react";
import { View } from "react-native";

/** The logo and the name in the space above a question, the same on each page of the start. */
export function LogoHero() {
  const { spacing } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: spacing.xl }}>
      <LogoMark size={72} />
      <AppText variant="title" style={{ marginTop: spacing.md }}>
        DoPlan
      </AppText>
    </View>
  );
}
