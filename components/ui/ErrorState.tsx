import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { AppText } from "./AppText";
import { Button } from "./Button";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  /** Show a quieter, inline variant inside an existing card or list. */
  compact?: boolean;
}

/**
 * Explicit failure state (DOP-113). Screens should never silently render an
 * empty list when the request failed: the person needs to know whether there is
 * nothing to show or the app could not reach the server.
 */
export function ErrorState({
  title,
  message,
  onRetry,
  compact = false,
}: ErrorStateProps) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();

  return (
    <View
      style={{
        alignItems: "center",
        paddingVertical: compact ? spacing.lg : spacing.xxxl,
        paddingHorizontal: spacing.xl,
        gap: spacing.sm,
      }}
    >
      <View
        style={{
          width: compact ? 40 : 56,
          height: compact ? 40 : 56,
          borderRadius: compact ? 20 : 28,
          backgroundColor: colors.dangerSoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons
          name="cloud-offline-outline"
          size={compact ? 20 : 26}
          color={colors.danger}
        />
      </View>
      <AppText variant={compact ? "footnote" : "subhead"} align="center">
        {title ?? t("common.loadFailed")}
      </AppText>
      <AppText
        variant="footnote"
        tone="secondary"
        align="center"
        style={{ maxWidth: 300 }}
      >
        {message ?? t("common.checkConnection")}
      </AppText>
      {onRetry ? (
        <Button
          label={t("common.retry")}
          variant="secondary"
          size="sm"
          icon="refresh"
          onPress={onRetry}
          style={{ marginTop: spacing.xs, alignSelf: "center", minWidth: 140 }}
        />
      ) : null}
    </View>
  );
}
