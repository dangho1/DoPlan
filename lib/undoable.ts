import { showToast } from "@/components/ui";
import { cancelEventAlert, setActivityReminder } from "@/lib/eventNotifications";
import { translate } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { removeWaitingRow } from "@/lib/outboxStore";
import { queryClient } from "@/lib/queryClient";
import { hide, removeLater, removeNow, show, withoutRemoved } from "@/lib/removals";
import { supabase } from "@/lib/supabase";
import { Alert, AppState } from "react-native";

const CALENDAR = [
  "familyCalendar",
  "upcomingEvents",
  "pendingActivities",
  "activities",
  "familySearch",
  "changes",
];
/** The lists that show rows of each kind. */
const LISTS = {
  calendar_events: CALENDAR,
  recurring_activities: CALENDAR,
  todos: ["todos", "changes"],
  expenses: ["expenses", "changes"],
  recurring_expenses: ["recurringExpenses"],
  contacts: ["contacts", "familySearch"],
} as const;

type Table = keyof typeof LISTS;

/** A little longer than the message with the button is there. */
const WAIT_MS = 6500;

// Whoever leaves the app has made up their mind.
AppState.addEventListener("change", (state) => {
  if (state === "background") void removeNow();
});

const refresh = (table: Table) => {
  for (const key of LISTS[table]) void queryClient.invalidateQueries({ queryKey: [key] });
};

/** Off the screen at once, without waiting for the lists to be read again. */
const hideInLists = (table: Table) => {
  for (const key of LISTS[table]) {
    queryClient.setQueriesData({ queryKey: [key] }, (data: unknown) => withoutRemoved(data));
  }
};

async function removeRows(table: Table, ids: readonly string[], onChanged?: () => void) {
  const { data, error } = await supabase.from(table).delete().in("id", [...ids]).select("id");
  if (error) {
    console.error(`Error deleting from ${table}:`, error);
    Alert.alert(translate("common.deleteFailed"), translate("common.tryAgain"));
  }
  // What the database kept is shown again.
  const removed = error ? [] : data.map(({ id }) => id);
  show(ids.filter((id) => !removed.includes(id)));
  // One at a time: they are all kept in one list on the phone.
  for (const id of removed) {
    if (table === "calendar_events") await cancelEventAlert(id);
    if (table === "recurring_activities") await setActivityReminder(id, null);
  }
  refresh(table);
  onChanged?.();
}

/**
 * Takes rows away with a moment to undo it. Throws without internet, when
 * nothing can be deleted.
 */
export function removeWithUndo(
  table: Table,
  ids: readonly string[],
  /** For a page that keeps its own copy of the rows. */
  onChanged?: () => void,
) {
  if (isOffline()) throw new Error("offline");
  const undo = removeLater(ids, () => removeRows(table, ids, onChanged), WAIT_MS);
  hideInLists(table);
  onChanged?.();
  showToast(translate("common.removed"), {
    label: translate("common.undo"),
    onPress: () => {
      if (!undo()) return;
      refresh(table);
      onChanged?.();
    },
  });
}

/** The button that takes back what was just added. */
export const undoAdded = (
  added: { table: Table; ids: readonly string[] }[],
  onChanged?: () => void,
) => ({
  label: translate("common.undo"),
  onPress: () => {
    void (async () => {
      for (const { table, ids } of added) {
        hide(ids);
        // It may still be waiting on the phone for internet.
        if (table !== "recurring_expenses") {
          for (const id of ids) await removeWaitingRow(id);
        }
        hideInLists(table);
        onChanged?.();
        if (!isOffline()) await removeRows(table, ids, onChanged);
      }
    })();
  },
});

/**
 * Reads how rows are before they are changed. What it gives back makes the
 * button that puts them back, or nothing when they could not be read.
 */
export async function beforeChange(
  table: "calendar_events" | "todos" | "expenses",
  ids: readonly string[],
  columns: readonly string[],
  onChanged?: () => void,
) {
  const { data } = await supabase
    .from(table)
    .select(["id", ...columns].join(", "))
    .in("id", [...ids]);
  const rows = (data ?? []) as unknown as ({ id: string } & Record<string, unknown>)[];
  if (rows.length !== ids.length) return undefined;
  return {
    label: translate("common.undo"),
    onPress: () => {
      void (async () => {
        const results = await Promise.all(
          rows.map(({ id, ...values }) =>
            supabase.from(table).update(values as never).eq("id", id),
          ),
        );
        if (results.some(({ error }) => error)) {
          Alert.alert(translate("common.saveFailed"), translate("common.tryAgain"));
        }
        refresh(table);
        onChanged?.();
      })();
    },
  };
}
