import { Ionicons } from "@expo/vector-icons";
import type { ErrorBoundaryProps } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { reportError } from "@/lib/crashReporting";
import { AppText } from "./ui/AppText";
import { LogoMark } from "./ui/Logo";
import { useLanguage } from "@/lib/i18n";

/**
 * Route-level error boundary. Expo Router renders this instead of the screen
 * that threw, so a single broken screen never leaves the app on a blank page.
 *
 * It deliberately avoids providers (safe-area, keyboard) because it can render
 * when the surrounding tree, including the root layout, failed.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const [retrying, setRetrying] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    reportError(error, { boundary: "route" });
  }, [error]);

  const handleRetry = useCallback(async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retry();
    } catch (retryError) {
      reportError(retryError, { boundary: "route", phase: "retry" });
    } finally {
      setRetrying(false);
    }
  }, [retry, retrying]);

  const details = __DEV__
    ? [error?.message, error?.stack].filter(Boolean).join("\n\n")
    : null;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.canvas,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: spacing.xxxl,
        paddingHorizontal: spacing.xl,
      }}
    >
      <LogoMark size={56} />
      <AppText
        variant="title"
        align="center"
        style={{ marginTop: spacing.xl }}
        accessibilityRole="header"
      >
        {t("error.title")}
      </AppText>
      <AppText
        variant="callout"
        tone="secondary"
        align="center"
        style={{ marginTop: spacing.sm, maxWidth: 320 }}
      >
        {t("error.body")}
      </AppText>

      <Pressable
        onPress={handleRetry}
        disabled={retrying}
        accessibilityRole="button"
        accessibilityLabel={t("common.retry")}
        accessibilityState={{ disabled: retrying, busy: retrying }}
        style={({ pressed }) => ({
          marginTop: spacing.xl,
          minHeight: 48,
          minWidth: 160,
          paddingHorizontal: spacing.xl,
          borderRadius: radius.md,
          backgroundColor: pressed ? colors.primaryPressed : colors.primary,
          opacity: retrying ? 0.7 : 1,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: spacing.sm,
        })}
      >
        {retrying ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <Ionicons name="refresh" size={18} color={colors.onPrimary} />
        )}
        <AppText variant="subhead" style={{ color: colors.onPrimary }}>
          {retrying ? t("error.retrying") : t("common.retry")}
        </AppText>
      </Pressable>

      {details ? (
        <View style={{ marginTop: spacing.xl, maxWidth: 360 }}>
          <Pressable
            onPress={() => setShowDetails((shown) => !shown)}
            accessibilityRole="button"
            accessibilityLabel={t("error.toggleDetails")}
          >
            <AppText variant="footnote" tone="muted" align="center">
              {showDetails ? t("error.hideDetails") : t("error.showDetails")}
            </AppText>
          </Pressable>
          {showDetails ? (
            <ScrollView
              style={{
                marginTop: spacing.sm,
                maxHeight: 180,
                borderWidth: 1,
                borderColor: colors.line,
                borderRadius: radius.sm,
                backgroundColor: colors.surface,
              }}
              contentContainerStyle={{ padding: spacing.sm }}
            >
              <AppText variant="caption" tone="muted" selectable>
                {details}
              </AppText>
            </ScrollView>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
