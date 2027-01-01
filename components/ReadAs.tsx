import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import type { ReadText } from "@/lib/readText";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";

/** Under the name: how what was written is understood, and a way to say no. */
export function ReadAs({ read, onDismiss }: { read: ReadText | null; onDismiss: () => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  if (!read) return null;

  const shortDay = (value: string) =>
    parseLocalDateInput(value)?.toLocaleDateString(getLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const details = [
    read.days && [...new Set([read.days.from, read.days.to])].map(shortDay).join(" – "),
    [read.start, read.end].filter(Boolean).join("–"),
    read.repeat && t(read.repeat === "weekly" ? "calendar.everyWeek" : "calendar.biweekly"),
  ].filter(Boolean);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 48,
        marginBottom: spacing.sm,
      }}
    >
      <Ionicons name="calendar-outline" size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText variant="callout" numberOfLines={1}>
          {read.name}
        </AppText>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>
          {details.join(" · ")}
        </AppText>
      </View>
      <Pressable accessibilityRole="button" hitSlop={14} onPress={onDismiss}>
        <AppText variant="callout" weight="600" tone="primary">
          {t("readAs.no")}
        </AppText>
      </Pressable>
    </View>
  );
}
