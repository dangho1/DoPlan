import { AppText, RowGroup } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import type { Household } from "@/lib/household";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

export const HOUSEHOLD_TEXT: Record<
  Household,
  { icon: keyof typeof Ionicons.glyphMap; label: TranslationKey; hint: TranslationKey }
> = {
  apart: { icon: "swap-horizontal", label: "household.apart", hint: "household.apartHint" },
  together: { icon: "home-outline", label: "household.together", hint: "household.togetherHint" },
  alone: { icon: "person-outline", label: "household.alone", hint: "household.aloneHint" },
  none: { icon: "calendar-outline", label: "household.none", hint: "household.noneHint" },
};

/** The same choices the first time and in the settings. One tap is the answer. */
export function HouseholdChoices({
  options,
  value,
  saving,
  onChoose,
}: {
  options: readonly Household[];
  value?: Household;
  /** The one being saved. */
  saving?: Household;
  onChoose: (household: Household) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  return (
    <View accessibilityRole="radiogroup">
      <RowGroup>
        {options.map((household) => {
          const { icon, label, hint } = HOUSEHOLD_TEXT[household];
          const selected = (saving ?? value) === household;
          return (
            <Pressable
              key={household}
              accessibilityRole="radio"
              accessibilityState={{ selected, busy: saving === household }}
              accessibilityLabel={`${t(label)}. ${t(hint)}`}
              disabled={!!saving}
              onPress={() => onChoose(household)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                minHeight: 64,
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.sm,
                backgroundColor: selected || pressed ? colors.primarySoft : colors.surface,
              })}
            >
              <Ionicons name={icon} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {t(label)}
                </AppText>
                <AppText variant="footnote" tone="secondary">
                  {t(hint)}
                </AppText>
              </View>
              {saving === household ? (
                <ActivityIndicator color={colors.primary} />
              ) : selected ? (
                <Ionicons name="checkmark" size={20} color={colors.primary} />
              ) : null}
            </Pressable>
          );
        })}
      </RowGroup>
    </View>
  );
}
