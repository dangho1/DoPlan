import React from "react";
import { Pressable, View } from "react-native";
import { AppText, Segmented, TimeField } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import type { CustodyDraft, WeekPattern } from "@/lib/calendar/types";
import { getWeekPatternForDate } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";

const DAY_WIDTH = 48;

interface CustodyDayTimesProps {
  guardian: { name: string; color: string };
  draft: CustodyDraft;
  /** Monday first. */
  dayLabels: string[];
  onWeekPattern: (pattern: WeekPattern) => void;
  onToggleDay: (day: number) => void;
  onTime: (day: number, field: "start" | "end", value: string) => void;
}

/** All seven days for one guardian: which they have, and from when to when. */
export function CustodyDayTimes({
  guardian,
  draft,
  dayLabels,
  onWeekPattern,
  onToggleDay,
  onTime,
}: CustodyDayTimesProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const fields = [
    { field: "start" as const, label: t("custody.fromTime") },
    { field: "end" as const, label: t("custody.toTime") },
  ];

  return (
    <View
      style={{
        gap: spacing.md,
        padding: spacing.lg,
        marginBottom: spacing.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <View
          style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: guardian.color }}
        />
        <AppText variant="subhead" accessibilityRole="header">
          {guardian.name}
        </AppText>
      </View>

      <View style={{ gap: spacing.xs }}>
        <Segmented<WeekPattern>
          options={[
            { value: "all", label: t("custody.everyWeek") },
            { value: "odd", label: t("custody.oddWeeks") },
            { value: "even", label: t("custody.evenWeeks") },
          ]}
          value={draft.weekPattern}
          onChange={onWeekPattern}
        />
        {draft.weekPattern === "all" ? null : (
          <AppText variant="footnote" tone="secondary">
            {t(
              getWeekPatternForDate(new Date()) === "odd"
                ? "custody.thisWeekOdd"
                : "custody.thisWeekEven",
            )}
          </AppText>
        )}
      </View>

      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <View style={{ width: DAY_WIDTH }} />
          {fields.map(({ field, label }) => (
            <AppText key={field} variant="label" tone="secondary" style={{ flex: 1 }}>
              {label}
            </AppText>
          ))}
        </View>
        {dayLabels.map((dayLabel, day) => {
          const selected = draft.days.includes(day);
          const range = draft.dayTimeRanges[day] ?? { start: "00:00", end: "23:59" };
          return (
            <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={t("custody.dayWith", { day: dayLabel, name: guardian.name })}
                onPress={() => onToggleDay(day)}
                style={({ pressed }) => ({
                  width: DAY_WIDTH,
                  minHeight: 50,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius.md,
                  backgroundColor: selected ? `${guardian.color}40` : colors.surfaceSunken,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <AppText
                  variant="footnote"
                  weight="600"
                  tone={selected ? "default" : "secondary"}
                  numberOfLines={1}
                >
                  {dayLabel}
                </AppText>
              </Pressable>
              {selected ? (
                fields.map(({ field, label }) => (
                  <TimeField
                    key={field}
                    label={`${dayLabel} · ${label}`}
                    hideLabel
                    value={range[field]}
                    onChange={(value) => onTime(day, field, value)}
                    style={{ flex: 1, marginBottom: 0 }}
                  />
                ))
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${dayLabel}: ${t("custody.addDay")}`}
                  onPress={() => onToggleDay(day)}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 50,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: radius.md,
                    borderWidth: 1.5,
                    borderStyle: "dashed",
                    borderColor: colors.line,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <AppText variant="callout" tone="secondary">
                    {t("custody.addDay")}
                  </AppText>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}
