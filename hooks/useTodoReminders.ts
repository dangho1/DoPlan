import { useChildren } from "@/hooks/queries/useChildren";
import {
  familyCalendarQuery,
  useFamilyCalendar,
  type FamilyCalendarData,
} from "@/hooks/queries/useFamilyCalendar";
import { useSharedLists } from "@/hooks/queries/useSharedLists";
import { useTodos } from "@/hooks/queries/useTodos";
import { getCustodySlots, NO_ONE_ID, OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { TODO_CATEGORY } from "@/lib/notificationAnswers";
import { listAsTodo } from "@/lib/sharedLists";
import { supabase } from "@/lib/supabase";
import { syncReminders, type PlannedNotification } from "@/lib/plannedNotifications";
import {
  addDays,
  canSee,
  daysBetween,
  hasDueDate,
  planTodoReminders,
  REMINDER_HOUR,
  todosTogether,
  type Holder,
  type Todo,
} from "@/lib/todos";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Custody further ahead is not looked up; everyone is reminded then. */
const MONTHS_AHEAD = 3;
/** Several changes in a row become one round. */
const WAIT_MS = 1500;

const monthKey = (day: string) => day.slice(0, 7);

/** Keeps the list live and this phone's reminders in step with it. */
export function useTodoReminders(userId: string | undefined) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { data: children } = useChildren(userId);
  const { todos, unavailable, isSuccess } = useTodos(userId);
  const { data: lists } = useSharedLists(userId);
  // Custody decides who is reminded, so a change of it plans them again.
  const { dataUpdatedAt: custodyChangedAt } = useFamilyCalendar(userId, undefined, new Date());

  // Its own channel: one table the database lacks would silence a shared one.
  const live = isSuccess && !unavailable;
  useEffect(() => {
    if (!userId || !live) return;
    const channel = supabase
      .channel(`todo-updates-${userId}-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["todos"] });
        void queryClient.invalidateQueries({ queryKey: ["changes"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [live, queryClient, userId]);

  useEffect(() => {
    if (!userId || !live || !children) return;
    let stopped = false;

    const plan = async () => {
      const now = new Date();
      const today = formatLocalDateKey(now);
      const left = [...todos, ...(lists ?? []).map(listAsTodo)].filter(
        (todo) => todo.status !== "done" && hasDueDate(todo) && todo.due_date >= today,
      );

      const lastDay = left.reduce((day, todo) => (todo.due_date > day ? todo.due_date : day), today);
      const months = new Map<string, FamilyCalendarData>();
      for (let ahead = left.length > 0 ? -1 : MONTHS_AHEAD + 1; ahead <= MONTHS_AHEAD; ahead++) {
        const month = new Date(now.getFullYear(), now.getMonth() + ahead, 1);
        const key = monthKey(formatLocalDateKey(month));
        // The month before only matters on the first, for who had the child yesterday.
        if (key < monthKey(addDays(today, -1)) || key > monthKey(lastDay)) continue;
        const query = familyCalendarQuery(userId, undefined, month);
        const data = isOffline()
          ? queryClient.getQueryData(query.queryKey)
          : await queryClient.fetchQuery(query).catch(() => queryClient.getQueryData(query.queryKey));
        if (data) months.set(key, data);
      }

      const holderFor =
        (todo: Todo) =>
        (day: string): Holder => {
          const childId = todo.child_id;
          if (childId === null) return "mine";
          const calendar = months.get(monthKey(day));
          const date = parseLocalDateInput(day);
          if (!calendar || !date) return "unknown";
          const minute = REMINDER_HOUR * 60;
          const owners =
            getCustodySlots(childId, date, calendar.custodySchedules, calendar.overrides).find(
              (slot) => slot.start <= minute && slot.end > minute,
            )?.owners ?? [];
          if (owners.includes(userId)) return "mine";
          // Someone without the app, or who does not see this one, cannot be
          // reminded, so the others are.
          return owners.some(
            (owner) =>
              owner !== NO_ONE_ID && !owner.startsWith(OTHER_PREFIX) && canSee(todo, owner),
          )
            ? "theirs"
            : "unknown";
        };

      // One for several children reminds once, about those it concerns that day.
      const planned = todosTogether(left).flatMap((together) => {
        const todo = together[0];
        const reminders = new Map<
          string,
          ReturnType<typeof planTodoReminders>[number] & { names: string[]; ids: string[] }
        >();
        for (const row of together) {
          const name = children.find(({ id }) => id === row.child_id)?.name.trim();
          if (row.child_id !== null && !name) continue;
          for (const reminder of planTodoReminders(row, holderFor(row), now)) {
            const key = `${reminder.kind}:${reminder.day}`;
            const names = [...(reminders.get(key)?.names ?? []), ...(name ? [name] : [])];
            const ids = [...(reminders.get(key)?.ids ?? []), row.id];
            reminders.set(key, { ...reminder, names, ids });
          }
        }
        const due = parseLocalDateInput(todo.due_date)?.toLocaleDateString(getLocale(), {
          weekday: "long",
          day: "numeric",
          month: "long",
        });
        return [...reminders.values()].map(
          ({ kind, day, at, names, ids }): PlannedNotification => {
            const child = names.join(", ");
            const days = daysBetween(day, todo.due_date);
            const daysLeft = days === 1 ? t("todo.dueTomorrow") : t("todo.daysLeft", { count: String(days) });
            const progress = t(todo.status === "started" ? "todo.started" : "todo.notStarted");
            return {
              id: `${todo.id}:${kind}:${day}`,
              at,
              // A list is done when everything on it is, so it has no button.
              ...(todos.some(({ id }) => id === todo.id)
                ? { data: { target: "todos", todoIds: ids }, category: TODO_CATEGORY }
                : { data: { target: "todos" } }),
              title: child ? `${child}: ${todo.title}` : todo.title,
              body:
                kind === "start"
                  ? t("todo.remindStart", { date: due ?? "" })
                  : kind === "last"
                    ? `${progress}. ${t("todo.dueTomorrow")}.`
                    : kind === "due"
                      ? `${t("todo.dueToday")}.`
                      : kind === "handover"
                        ? `${t("todo.remindHandover", { child })} ${progress}. ${daysLeft}.`
                        : `${progress}. ${daysLeft}.`,
            };
          },
        );
      });
      if (!stopped) await syncReminders("todo", planned);
    };

    const timer = setTimeout(
      () => void plan().catch((error) => console.warn("[todos] could not plan reminders:", error)),
      WAIT_MS,
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [children, custodyChangedAt, language, lists, live, queryClient, t, todos, userId]);

  // The tabs go away when you sign out, and so does what was yours.
  useEffect(() => {
    if (!userId) return;
    return () => void syncReminders("todo", []);
  }, [userId]);
}
