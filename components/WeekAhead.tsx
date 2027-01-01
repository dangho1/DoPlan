import { openTodos } from "@/components/TodoSwipe";
import { useMarkWeekSeen, useWeekSeen } from "@/hooks/queries/useWeekAhead";
import { useWeek, type WeekLine } from "@/hooks/useWeek";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { weekToPlan } from "@/lib/weekAhead";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText, Button, Card, formatDateRange, showToast } from "./ui";

/**
 * On Sunday and Monday: the whole week in a few lines, until it has been looked
 * through. What happens on each day is in the calendar and further down.
 */
export function WeekAhead({ userId }: { userId: string | undefined }) {
  const monday = weekToPlan(new Date());
  const { data: seen } = useWeekSeen(userId);
  if (!monday || seen === undefined || seen === formatLocalDateKey(monday)) return null;
  return <WeekCard userId={userId} monday={monday} />;
}

function WeekCard({ userId, monday }: { userId: string | undefined; monday: Date }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const router = useRouter();
  const markSeen = useMarkWeekSeen(userId);
  const rows = useWeek(userId, monday);
  const open: Record<WeekLine["to"], () => void> = {
    calendar: () => router.navigate("/combined-calendar"),
    todos: openTodos,
    packing: () => router.push("/packing"),
    inbox: () => router.push("/inbox"),
  };
  // An empty week is nothing to look through.
  if (!rows || rows.length === 0) return null;
  const from = formatLocalDateKey(monday);
  const to = formatLocalDateKey(
    new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6),
  );

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: spacing.xs,
        }}
      >
        <AppText variant="subhead" accessibilityRole="header">
          {t(new Date().getDay() === 1 ? "week.this" : "week.next")}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {formatDateRange({ from, to })}
        </AppText>
      </View>
      {rows.map((row) => (
        <WeekRow key={row.icon + row.text} icon={row.icon} text={row.text} open={open[row.to]} />
      ))}
      <Button
        label={t("week.done")}
        size="sm"
        style={{ marginTop: spacing.sm }}
        onPress={() => {
          markSeen.mutate(from);
          showToast(t("week.doneToast"));
        }}
      />
    </Card>
  );
}

function WeekRow({
  icon,
  text,
  open,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  open: () => void;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 40,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={20} color={icon === "hourglass-outline" ? colors.warning : colors.primary} />
      <AppText variant="callout" style={{ flex: 1 }}>
        {text}
      </AppText>
      <Ionicons name="chevron-forward" size={16} color={colors.primary} />
    </Pressable>
  );
}
