import { AppText, formatDateRange } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { countRangeDays, type OverrideRange } from "@/lib/calendar/overrideRange";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { CalendarSheet } from "./CalendarSheet";

/** One row for one day or several, chosen in the same calendar as everywhere else. */
export function DateRangeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: OverrideRange;
  onChange: (range: OverrideRange) => void;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const days = countRangeDays(value);
  const summary = `${formatDateRange(value)}${
    days > 1 ? ` · ${t("date.dayCount", { count: String(days) })}` : ""
  }`;

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${summary}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 50,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: colors.line,
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
        })}
      >
        <Ionicons name="calendar-outline" size={18} color={colors.inkTertiary} />
        <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>
          {summary}
        </AppText>
        <Ionicons name="chevron-down" size={16} color={colors.inkTertiary} />
      </Pressable>
      <CalendarSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label}
        range={value}
        summary={summary}
        onChange={onChange}
      />
    </View>
  );
}
