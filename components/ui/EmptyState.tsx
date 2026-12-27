import React from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";
import { Button } from "./Button";

interface EmptyStateProps {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Another way on, just as good. */
  otherLabel?: string;
  onOther?: () => void;
}

/** Empty screens are an invitation to act, not a dead end. */
export function EmptyState({
  icon = "sparkles-outline",
  title,
  message,
  actionLabel,
  onAction,
  otherLabel,
  onOther,
}: EmptyStateProps) {
  const { colors, spacing } = useTheme();

  return (
    <View style={{ alignItems: "center", paddingVertical: spacing.xxxl + 8, paddingHorizontal: spacing.xl }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: colors.primarySoft,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: spacing.lg,
        }}
      >
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <AppText variant="subhead" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText
          variant="footnote"
          tone="secondary"
          align="center"
          style={{ marginTop: 6, maxWidth: 300 }}
        >
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="secondary"
          size="sm"
          fullWidth={false}
          style={{ alignSelf: "center", marginTop: spacing.lg }}
        />
      ) : null}
      {otherLabel && onOther ? (
        <Button
          label={otherLabel}
          onPress={onOther}
          variant="secondary"
          size="sm"
          fullWidth={false}
          style={{ alignSelf: "center", marginTop: spacing.sm }}
        />
      ) : null}
    </View>
  );
}
