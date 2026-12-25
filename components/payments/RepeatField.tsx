import { AppText, Chip, Field, Segmented } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { INTERVAL_UNITS, type Interval, type IntervalUnit } from "@/lib/recurringExpenses";
import React from "react";
import { View } from "react-native";

/** The count is text while it is typed. Null for something that happens once. */
export type Repeat = { unit: IntervalUnit; count: string } | null;

/** The number typed, or null when it is not one that works. */
export function readRepeat(repeat: NonNullable<Repeat>): Interval | null {
  const count = Number(repeat.count);
  return Number.isInteger(count) && count >= 1 && count <= 99 ? { unit: repeat.unit, count } : null;
}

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

/** Once, every month or anything else. */
export function RepeatField({
  value,
  onChange,
  canBeOnce,
}: {
  value: Repeat;
  onChange: (value: Repeat) => void;
  canBeOnce: boolean;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const intervalText = useIntervalText();
  const monthly = value?.unit === "month" && value.count === "1";
  const [other, setOther] = React.useState(!!value && !monthly);
  const interval = value && readRepeat(value);

  return (
    <View style={{ marginTop: spacing.md }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {t("expenses.howOften")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {canBeOnce ? (
          <Chip
            label={t("calendar.once")}
            selected={!value}
            onPress={() => {
              setOther(false);
              onChange(null);
            }}
          />
        ) : null}
        <Chip
          label={t("expenses.every.month")}
          selected={monthly && !other}
          onPress={() => {
            setOther(false);
            onChange({ unit: "month", count: "1" });
          }}
        />
        <Chip
          label={other && interval ? intervalText(interval) : t("payments.other")}
          selected={!!value && other}
          onPress={() => {
            if (other) return;
            setOther(true);
            onChange({ unit: "week", count: "2" });
          }}
        />
      </View>
      {value && other ? (
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm }}
        >
          <AppText variant="callout">{t("expenses.everyNth")}</AppText>
          <View style={{ width: 64 }}>
            <Field
              accessibilityLabel={t("expenses.howOften")}
              value={value.count}
              onChangeText={(count) => onChange({ ...value, count })}
              keyboardType="number-pad"
              maxLength={2}
              selectTextOnFocus
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
          {t("expenses.everyNthEnd") ? (
            <AppText variant="callout">{t("expenses.everyNthEnd")}</AppText>
          ) : null}
          <View style={{ flex: 1 }}>
            <Segmented
              value={value.unit}
              onChange={(unit) => onChange({ ...value, unit })}
              options={INTERVAL_UNITS.map((unit) => ({
                value: unit,
                label: t(`expenses.unit.${unit}`),
              }))}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
