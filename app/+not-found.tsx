import { router, Stack } from "expo-router";
import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, LogoMark } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";

export default function NotFoundScreen() {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: spacing.xxl,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        <LogoMark size={56} />
        <AppText variant="headline" align="center" style={{ marginTop: spacing.xl }}>
          This page doesn&apos;t exist
        </AppText>
        <AppText variant="body" tone="secondary" align="center" style={{ marginTop: spacing.sm }}>
          The link may be old, or the screen has moved. If it still doesn&apos;t work, go home.
        </AppText>
        <Button
          label="Go to home"
          onPress={() => router.replace("/(tabs)")}
          style={{ marginTop: spacing.xxl, maxWidth: 280 }}
        />
      </View>
    </>
  );
}
