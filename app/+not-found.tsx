import { router, Stack } from "expo-router";
import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, LogoMark } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";

export default function NotFoundScreen() {
  const { t } = useLanguage();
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
          {t("error.notFoundTitle")}
        </AppText>
        <AppText variant="body" tone="secondary" align="center" style={{ marginTop: spacing.sm }}>
          {t("error.notFoundBody")}
        </AppText>
        <Button
          label={t("common.goHome")}
          onPress={() => router.replace("/(tabs)")}
          style={{ marginTop: spacing.xxl, alignSelf: "center", width: "100%", maxWidth: 280 }}
        />
      </View>
    </>
  );
}
