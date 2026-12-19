import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText, IconButton } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";

interface MonthPickerProps {
  /** Any day in the month shown now. */
  value: Date;
  locale: string;
  /** Called with the first day of the chosen month. */
  onPick: (month: Date) => void;
}

/** A year of months at a glance, to get far ahead in two taps (DOP-185). */
export function MonthPicker({ value, locale, onPick }: MonthPickerProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const [year, setYear] = useState(value.getFullYear());
  const today = new Date();

  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: spacing.sm,
        }}
      >
        <IconButton icon="chevron-back" label={t("date.prevYear")} onPress={() => setYear(year - 1)} />
        <AppText variant="subhead">{year}</AppText>
        <IconButton icon="chevron-forward" label={t("date.nextYear")} onPress={() => setYear(year + 1)} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {Array.from({ length: 12 }, (_, index) => {
          const month = new Date(year, index, 1);
          const isShown = year === value.getFullYear() && index === value.getMonth();
          const isThisMonth = year === today.getFullYear() && index === today.getMonth();
          return (
            <View key={index} style={{ width: `${100 / 3}%`, padding: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={month.toLocaleDateString(locale, { month: "long", year: "numeric" })}
                accessibilityState={{ selected: isShown }}
                onPress={() => onPick(month)}
                style={({ pressed }) => ({
                  minHeight: 52,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: isThisMonth ? colors.primary : "transparent",
                  backgroundColor: isShown
                    ? colors.primary
                    : pressed
                      ? colors.primarySoft
                      : colors.surfaceSunken,
                })}
              >
                <AppText
                  variant="callout"
                  weight={isShown || isThisMonth ? "600" : "400"}
                  style={{ color: isShown ? colors.onPrimary : colors.ink }}
                >
                  {month.toLocaleDateString(locale, { month: "short" })}
                </AppText>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}
