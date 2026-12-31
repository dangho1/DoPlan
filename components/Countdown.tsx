import { useNextBreak } from "@/hooks/queries/useWeekAhead";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { daysUntil, isSoon, nextBirthday } from "@/lib/weekAhead";
import React from "react";
import { View } from "react-native";
import { AppText } from "./ui";

/** Something to look forward to: the next birthday or break, whichever comes first. */
export function Countdown({
  userId,
  items,
}: {
  userId: string | undefined;
  items: readonly { id: string; name: string; date_of_birth?: string | null }[];
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: off } = useNextBreak(userId, items.map(({ id }) => id));
  const today = new Date();
  const birthday = nextBirthday(items, today);
  // From what was loaded earlier, so the days are counted again.
  const breakDays = off ? daysUntil(today, new Date(off.start_time)) : null;

  const text =
    off && breakDays !== null && isSoon(breakDays) && (!birthday || breakDays < birthday.days)
      ? `🎒 ${t("soon.break", { name: off.activity_name?.trim() || t("soon.aBreak"), count: String(breakDays) })}`
      : birthday
        ? `🎂 ${t("soon.birthday", {
            name: birthday.names.reduce((first, last) => t("custody.and", { first, last })),
            count: String(birthday.days),
          })}`
        : null;
  if (!text) return null;
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <AppText variant="footnote" tone="secondary">
        {text}
      </AppText>
    </View>
  );
}
