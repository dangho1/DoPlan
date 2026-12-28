import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { daysBetween, hasDueDate, type Todo } from "@/lib/todos";

/** How long is left, or when to begin, in a few words. Empty when it can be done whenever. */
export function useWhenText() {
  const { t } = useLanguage();
  const today = formatLocalDateKey(new Date());
  const shortDay = (day: string) =>
    parseLocalDateInput(day)?.toLocaleDateString(getLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    }) ?? day;

  return (todo: Pick<Todo, "start_date" | "due_date" | "status">) => {
    if (!hasDueDate(todo)) return "";
    const days = daysBetween(today, todo.due_date);
    if (days < 0) return t(days === -1 ? "todo.lateOne" : "todo.late", { count: String(-days) });
    if (days === 0) return t("todo.dueToday");
    if (days === 1) return t("todo.dueTomorrow");
    if (todo.start_date > today && todo.status === "open") {
      return t("todo.startsOn", { date: shortDay(todo.start_date), due: shortDay(todo.due_date) });
    }
    return t("todo.daysLeft", { count: String(days) });
  };
}
