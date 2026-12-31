import { openTodos } from "@/components/TodoSwipe";
import { useChildren } from "@/hooks/queries/useChildren";
import { useTodos } from "@/hooks/queries/useTodos";
import { useMarkWeekSeen, useWeekSeen } from "@/hooks/queries/useWeekAhead";
import { useFamilyDays } from "@/hooks/useFamilyDays";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { itemsOn } from "@/lib/packing";
import { todosTogether } from "@/lib/todos";
import { runsOf, weekToPlan } from "@/lib/weekAhead";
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
  const { data: children = [] } = useChildren(userId);
  const { todos } = useTodos(userId);
  const dayFrom = (count: number) =>
    new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + count);
  const days = Array.from({ length: 7 }, (_, index) => dayFrom(index));
  // The week can fall in two months, and each month is loaded on its own.
  const first = useFamilyDays(userId, days[0]);
  const last = useFamilyDays(userId, days[6]);
  if (!first.hasLoaded || !last.hasLoaded) return null;
  const monthOf = (day: Date) => (day.getMonth() === days[0].getMonth() ? first : last);

  const weekday = (index: number) =>
    days[index].toLocaleDateString(getLocale(), { weekday: "short" }).replace(".", "");

  // Children who are at the same places all week share a line.
  const places = new Map<string, string[]>();
  for (const child of children) {
    const text = runsOf(days.map((day) => monthOf(day).getHolderText(day, child.id)))
      .map(({ label, from, to }) =>
        from === 0 && to === 6
          ? t("week.allWeek", { who: label })
          : `${label} ${weekday(from)}${from === to ? "" : `–${weekday(to)}`}`,
      )
      .join(" · ");
    if (text) places.set(text, [...(places.get(text) ?? []), child.name.trim()]);
  }

  const events = new Map(
    days
      .flatMap((day) => monthOf(day).getEventsForDate(day))
      .filter((event) => !event.isCancelled && !event.isDeclined && !event.isLapsed && !event.isBreak)
      .map((event) => [event.id, event]),
  );
  const waiting =
    [...events.values()].filter(({ isPending }) => isPending).length +
    days
      .flatMap((day) => monthOf(day).getCustodyText(day).waiting)
      .filter(({ isSchedule }) => !isSchedule).length;
  const from = formatLocalDateKey(days[0]);
  const to = formatLocalDateKey(days[6]);
  const due = todosTogether(
    todos.filter((todo) => todo.status !== "done" && todo.due_date >= from && todo.due_date <= to),
  ).length;
  // Only what this parent sends along.
  const packing = days.flatMap((day, index) =>
    children.some(
      (child) => itemsOn(child, formatLocalDateKey(day)).length > 0 && monthOf(day).leavesMe(day, child.id),
    )
      ? [weekday(index)]
      : [],
  );

  const rows = [
    ...[...places].map(([text, names]) => ({
      icon: "home-outline" as const,
      text: names.length === children.length ? text : `${names.join(", ")}: ${text}`,
      open: () => router.navigate("/combined-calendar"),
    })),
    ...(events.size > 0
      ? [{
          icon: "calendar-outline" as const,
          text: events.size === 1 ? t("week.event") : t("week.events", { count: String(events.size) }),
          open: () => router.navigate("/combined-calendar"),
        }]
      : []),
    ...(due > 0
      ? [{
          icon: "checkbox-outline" as const,
          text: t("week.todos", { count: String(due) }),
          open: openTodos,
        }]
      : []),
    ...(packing.length > 0
      ? [{
          icon: "bag-outline" as const,
          text: t("week.pack", { days: packing.join(", ") }),
          open: () => router.push("/packing"),
        }]
      : []),
    ...(waiting > 0
      ? [{
          icon: "hourglass-outline" as const,
          text: t("week.waiting", { count: String(waiting) }),
          open: () => router.push("/inbox"),
        }]
      : []),
  ];
  // An empty week is nothing to look through.
  if (rows.length === 0) return null;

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
        <WeekRow key={row.icon + row.text} {...row} />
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
