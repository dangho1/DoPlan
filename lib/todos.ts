import { formatLocalDateKey, parseLocalDateInput } from "./calendar/utils";
import { groupSentTogether } from "./sentTogether";

export type TodoStatus = "open" | "started" | "done";

export type Todo = {
  id: string;
  /** Null for one of your own, which only you see. */
  child_id: string | null;
  title: string;
  notes: string | null;
  /** The day to begin, YYYY-MM-DD. It is brought up from then on. */
  start_date: string;
  /** The day it has to be done, or `NO_DUE_DATE`. */
  due_date: string;
  status: TodoStatus;
  status_by: string | null;
  status_at: string | null;
  created_by: string | null;
  created_at?: string | null;
  /** The only ones who see it. Null when everyone who shares the child does. */
  visible_to: string[] | null;
  /** Added without internet and not sent yet. */
  waiting?: boolean;
};

/**
 * The due date of what has none, like a shopping list. The database wants a
 * date for every to-do, and this one sorts last. Not later than this: older
 * versions of the app go through every day until then to plan reminders.
 */
export const NO_DUE_DATE = "2099-12-31";

export const hasDueDate = ({ due_date }: Pick<Todo, "due_date">): boolean =>
  due_date !== NO_DUE_DATE;

export const canSee = (todo: Pick<Todo, "visible_to">, userId: string): boolean =>
  todo.visible_to === null || todo.visible_to.includes(userId);

/**
 * What to store when some guardians are left out. Hiding it from nobody stores
 * nothing, so a guardian who joins later sees it too.
 */
export const visibleToOf = (
  guardianIds: readonly string[],
  hiddenIds: readonly string[],
  me: string,
): string[] | null => {
  const others = guardianIds.filter((id) => id !== me);
  const shown = others.filter((id) => !hiddenIds.includes(id));
  return shown.length === others.length ? null : [me, ...shown];
};

/** One to-do for several people is a row for each, but always shown as one. */
export const todosTogether = (todos: readonly Todo[]): Todo[][] =>
  groupSentTogether(todos, (todo) =>
    todo.created_at
      ? JSON.stringify([todo.created_at, todo.title, todo.due_date])
      : null,
  );

/** What saving a change means when a to-do should be for exactly these. */
export const planTodoMove = (current: readonly string[], chosen: readonly string[]) => ({
  keep: current.filter((id) => chosen.includes(id)),
  add: chosen.filter((id) => !current.includes(id)),
  remove: current.filter((id) => !chosen.includes(id)),
});

/** How many days before the due day to begin, unless another day is picked. */
const START_DAYS_BEFORE = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (day: string, count: number): string => {
  const date = parseLocalDateInput(day);
  if (!date) return day;
  return formatLocalDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + count));
};

/** Whole days between two dates, also across a change to summer time. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** The day to begin, never before today. */
export const suggestStart = (due: string, today: string): string => {
  const start = addDays(due, -START_DAYS_BEFORE);
  const earliest = today < due ? today : due;
  return start < earliest ? earliest : start;
};

const byDue = (a: Todo, b: Todo) =>
  a.due_date.localeCompare(b.due_date) || a.title.localeCompare(b.title);

/**
 * What has to be done on a day. Today also has what is late. Something ticked
 * off stays until tomorrow, so a slip of the finger is easy to take back.
 */
export const todosForDay = (todos: readonly Todo[], day: string, today: string) =>
  todosTogether([...todos].sort(byDue)).filter((together) =>
    together.some(
      (todo) =>
        (todo.status !== "done" ||
          (!!todo.status_at && formatLocalDateKey(new Date(todo.status_at)) === today)) &&
        (todo.due_date === day || (day === today && todo.due_date < today)),
    ),
  ).flat();

/** What to work on now, what comes later and what is done. */
export const groupTodos = (todos: readonly Todo[], today: string) => {
  const together = todosTogether([...todos].sort(byDue));
  // Done once it is done for everyone it is for.
  const isLeft = (rows: Todo[]) => rows.some((todo) => todo.status !== "done");
  const left = together.filter(isLeft);
  // Something begun early is something to work on.
  const isNow = (rows: Todo[]) =>
    rows.some((todo) => todo.start_date <= today || todo.status === "started");
  return {
    now: left.filter(isNow).flat(),
    later: left.filter((rows) => !isNow(rows)).flat(),
    done: together
      .filter((rows) => !isLeft(rows))
      .flat()
      .sort((a, b) => (b.status_at ?? "").localeCompare(a.status_at ?? "")),
  };
};

/** After school, when there is still time to do something about it. */
export const REMINDER_HOUR = 17;
const DUE_DAY_HOUR = 8;
/** Shorter than this and a reminder halfway is only noise. */
const HALFWAY_FROM_DAYS = 4;

export type TodoReminderKind = "start" | "halfway" | "last" | "due" | "handover";
export type TodoReminder = { kind: TodoReminderKind; day: string; at: Date };

/** Who has the child on a day, as far as this phone's user is concerned. */
export type Holder = "mine" | "theirs" | "unknown";

/**
 * When this phone brings a to-do up. Whoever has the child that day is
 * reminded; when nobody knows who that is, everyone is. If the child changes
 * home on the way, the one who takes over hears what is left.
 */
export const planTodoReminders = (
  todo: Pick<Todo, "start_date" | "due_date" | "status">,
  holderOn: (day: string) => Holder,
  now: Date,
): TodoReminder[] => {
  if (todo.status === "done" || !hasDueDate(todo)) return [];
  const { start_date: start, due_date: due } = todo;
  const reminder = (kind: TodoReminderKind, day: string, hour = REMINDER_HOUR): TodoReminder => {
    const date = parseLocalDateInput(day) ?? now;
    return {
      kind,
      day,
      at: new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour),
    };
  };
  const length = daysBetween(start, due);
  if (length <= 0) {
    return holderOn(due) === "theirs"
      ? []
      : [reminder("due", due, DUE_DAY_HOUR)].filter(({ at }) => at > now);
  }

  const last = addDays(due, -1);
  const own = [
    ...(todo.status === "open" && start !== last ? [reminder("start", start)] : []),
    ...(todo.status === "open" && length >= HALFWAY_FROM_DAYS
      ? [reminder("halfway", addDays(start, Math.floor(length / 2)))]
      : []),
    reminder("last", last),
  ].filter(({ day }) => holderOn(day) !== "theirs");

  const today = formatLocalDateKey(now);
  const handovers: TodoReminder[] = [];
  for (let day = start > today ? start : today; day < due; day = addDays(day, 1)) {
    if (own.some((other) => other.day === day)) continue;
    if (holderOn(day) === "mine" && holderOn(addDays(day, -1)) === "theirs") {
      handovers.push(reminder("handover", day));
    }
  }

  return [...own, ...handovers]
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
};
