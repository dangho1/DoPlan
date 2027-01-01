import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { choiceOf, type HandoverChoice, type HandoverNote } from "@/lib/handoverNotes";
import { translate, useLanguage, type TranslationKey } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

type Icon = keyof typeof Ionicons.glyphMap;

export const CHOICES: Record<HandoverChoice, { text: TranslationKey; icon: Icon }> = {
  medicine: { text: "handover.medicine", icon: "medkit-outline" },
  homework: { text: "handover.homework", icon: "book-outline" },
  gym: { text: "handover.gym", icon: "shirt-outline" },
  sleep: { text: "handover.sleep", icon: "moon-outline" },
  ate: { text: "handover.ate", icon: "restaurant-outline" },
  cold: { text: "handover.cold", icon: "thermometer-outline" },
};

export const itemText = (item: string) => {
  const choice = choiceOf(item);
  return choice ? translate(CHOICES[choice].text) : item.replace(/^#/, "");
};

/** In one line, for the calendar. */
export const describeNote = ({ items, note }: Pick<HandoverNote, "items" | "note">) =>
  [...items.map(itemText), note].filter(Boolean).join(", ") || translate("handover.nothing");

/** One thing on each line, as whoever takes over reads it. */
export function HandoverItems({ items, note }: Pick<HandoverNote, "items" | "note">) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const rows: { text: string; icon: Icon }[] = [
    ...items.map((item) => {
      const choice = choiceOf(item);
      return { text: itemText(item), icon: choice ? CHOICES[choice].icon : ("checkmark" as const) };
    }),
    ...(note ? [{ text: note, icon: "create-outline" as const }] : []),
  ];
  if (rows.length === 0) rows.push({ text: t("handover.nothing"), icon: "checkmark-circle-outline" });

  return (
    <View style={{ gap: spacing.xs }}>
      {rows.map(({ text, icon }, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Ionicons name={icon} size={18} color={colors.primary} />
          <AppText variant="callout" style={{ flex: 1 }}>
            {text}
          </AppText>
        </View>
      ))}
    </View>
  );
}
