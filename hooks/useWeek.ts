import { useChildren } from "@/hooks/queries/useChildren";
import { useTodos } from "@/hooks/queries/useTodos";
import { useFamilyDays } from "@/hooks/useFamilyDays";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { itemsOn } from "@/lib/packing";
import { todosTogether } from "@/lib/todos";
import { runsOf } from "@/lib/weekAhead";
import type { Ionicons } from "@expo/vector-icons";

export type WeekLine = {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  /** Where there is more about it. */
  to: "calendar" | "todos" | "packing" | "inbox";
};

/**
 * A week in a few lines, for Home and for the notice on Sunday, so that both say
 * the same. Null until it is loaded, and no lines when there is nothing on.
 */
export function useWeek(userId: string | undefined, monday: Date): WeekLine[] | null {
  const { t } = useLanguage();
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

  return [
    ...[...places].map(([text, names]) => ({
      icon: "home-outline" as const,
      text: names.length === children.length ? text : `${names.join(", ")}: ${text}`,
      to: "calendar" as const,
    })),
    ...(events.size > 0
      ? [{
          icon: "calendar-outline" as const,
          text: events.size === 1 ? t("week.event") : t("week.events", { count: String(events.size) }),
          to: "calendar" as const,
        }]
      : []),
    ...(due > 0
      ? [{
          icon: "checkbox-outline" as const,
          text: t("week.todos", { count: String(due) }),
          to: "todos" as const,
        }]
      : []),
    ...(packing.length > 0
      ? [{
          icon: "bag-outline" as const,
          text: t("week.pack", { days: packing.join(", ") }),
          to: "packing" as const,
        }]
      : []),
    ...(waiting > 0
      ? [{
          icon: "hourglass-outline" as const,
          text: t("week.waiting", { count: String(waiting) }),
          to: "inbox" as const,
        }]
      : []),
  ];
}
