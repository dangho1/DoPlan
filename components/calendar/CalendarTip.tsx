import { AppText, Button, Card } from "@/components/ui";
import { useIsKid } from "@/hooks/queries/useKids";
import { useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

/** What the marks in the month mean, until it is put away once. */
export function CalendarTip({ userId, color }: { userId: string | undefined; color?: string }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const isKid = useIsKid();
  const { data: seen } = useSeenTip("calendar", userId);
  const markSeen = useMarkTipSeen("calendar", userId);
  if (seen !== false) return null;

  const mark = color ?? colors.primary;
  const row = (sign: React.ReactNode, text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
      <View style={{ width: 22, alignItems: "center" }}>{sign}</View>
      <AppText variant="footnote" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );

  return (
    <Card style={{ marginTop: spacing.sm, gap: spacing.sm }}>
      <AppText variant="callout" weight="600">
        {t("calendarTip.title")}
      </AppText>
      {isKid
        ? null
        : row(
            <View style={{ width: 22, height: 4, borderRadius: 2, backgroundColor: mark }} />,
            t("calendarTip.line"),
          )}
      {row(
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: mark }} />,
        t("calendarTip.dot"),
      )}
      {row(
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primary,
          }}
        >
          <Ionicons name="swap-horizontal" size={13} color={colors.onPrimary} />
        </View>,
        t("calendarTip.handover"),
      )}
      {row(
        <Ionicons name="hand-left-outline" size={18} color={colors.primary} />,
        t("calendarTip.tap"),
      )}
      <Button
        label={t("calendarTip.done")}
        size="sm"
        style={{ marginTop: spacing.xs }}
        onPress={() => markSeen.mutate()}
      />
    </Card>
  );
}
