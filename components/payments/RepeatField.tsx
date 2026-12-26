import { AppText, Chip } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { COMMON_INTERVALS, sameInterval, type Interval } from "@/lib/recurringExpenses";
import React, { useState } from "react";
import { View } from "react-native";

/** "Every other week". */
export function useIntervalText() {
  const { t } = useLanguage();
  return ({ unit, count }: Interval) =>
    count === 1
      ? t(`expenses.every.${unit}`)
      : unit === "week" && count === 2
        ? t("expenses.everyOtherWeek")
        : t(`expenses.everyMany.${unit}`, { count: String(count) });
}

/** How often, with one tap. Null for something that happens once. */
export function RepeatField({
  value,
  onChange,
  canBeOnce,
}: {
  value: Interval | null;
  onChange: (value: Interval | null) => void;
  canBeOnce: boolean;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const intervalText = useIntervalText();
  // One saved with an older version can be something else. It stays as a choice.
  const [first] = useState(value);
  const choices =
    first && !COMMON_INTERVALS.some((interval) => sameInterval(interval, first))
      ? [...COMMON_INTERVALS, first]
      : COMMON_INTERVALS;

  return (
    <View style={{ marginTop: spacing.md }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {t("expenses.howOften")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {canBeOnce ? (
          <Chip label={t("calendar.once")} selected={!value} onPress={() => onChange(null)} />
        ) : null}
        {choices.map((interval) => (
          <Chip
            key={`${interval.count}-${interval.unit}`}
            label={intervalText(interval)}
            selected={!!value && sameInterval(interval, value)}
            onPress={() => onChange(interval)}
          />
        ))}
      </View>
    </View>
  );
}
