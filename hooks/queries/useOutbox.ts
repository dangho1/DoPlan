import type { FamilyCalendarData } from "@/hooks/queries/useFamilyCalendar";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { translate } from "@/lib/i18n";
import type { OutboxItem, OutboxRow, OutboxTable } from "@/lib/outbox";
import {
  getOutbox,
  openOutbox,
  removeWaitingRow,
  sendOutbox,
  subscribeToOutbox,
} from "@/lib/outboxStore";
import { notRemoved } from "@/lib/removals";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Alert, AppState } from "react-native";

/** Tries again now and then, for a connection that is there but does not work. */
const RETRY_MS = 30_000;

const CALENDAR = ["familyCalendar", "upcomingEvents", "pendingActivities"];
const REFRESHES: Record<OutboxTable, string[]> = {
  calendar_events: CALENDAR,
  recurring_activities: [...CALENDAR, "activities"],
  messages: ["messages", "conversations"],
  expenses: ["expenses"],
  contacts: ["contacts"],
  custody_override_requests: ["custodyOverrideRequests"],
  todos: ["todos"],
};

export const useOutbox = (): OutboxItem[] =>
  useSyncExternalStore(subscribeToOutbox, getOutbox, getOutbox);

/** Sends what waits at start, when the internet is back and when the app is opened. */
export function useOutboxSync(userId: string | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    void openOutbox(userId, (table) =>
      Promise.all(
        REFRESHES[table].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
    ).then(sendOutbox);
    const send = () => void sendOutbox();
    const offline = onlineManager.subscribe((online) => {
      if (online) send();
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") send();
    });
    const timer = setInterval(send, RETRY_MS);
    return () => {
      offline();
      app.remove();
      clearInterval(timer);
    };
  }, [queryClient, userId]);
}

/** Rows added on this phone that are not in `loaded` yet. */
export function useWaitingRows(table: OutboxTable): { row: OutboxRow; item: OutboxItem }[] {
  const items = useOutbox();
  return useMemo(
    () =>
      items
        .filter((item) => item.table === table)
        .flatMap((item) => notRemoved(item.rows).map((row) => ({ row, item }))),
    [items, table],
  );
}

/** The calendar with what was added without internet. */
export function useWithWaiting(data: FamilyCalendarData, childId?: string): FamilyCalendarData {
  const events = useWaitingRows("calendar_events");
  const activities = useWaitingRows("recurring_activities");

  return useMemo(() => {
    if (events.length + activities.length === 0) return data;
    const shown = (id: unknown) =>
      id === null ? !childId : data.children.some((child) => child.id === id);
    const missing = <T extends { id: string }>(
      waiting: typeof events,
      loaded: readonly { id: string }[],
    ) =>
      waiting
        .filter(({ row }) => shown(row.child_id) && !loaded.some(({ id }) => id === row.id))
        .map(
          ({ row, item }) =>
            ({
              ...row,
              created_at: item.id,
              child_id: row.child_id ?? PERSONAL_ID,
              approval_status: "approved",
              waiting: !item.sent,
            }) as unknown as T,
        );
    return {
      ...data,
      events: [...data.events, ...missing<(typeof data.events)[number]>(events, data.events)],
      recurringActivities: [
        ...data.recurringActivities,
        ...missing<(typeof data.recurringActivities)[number]>(activities, data.recurringActivities),
      ],
    };
  }, [activities, childId, data, events]);
}

/** What waits is not on the server, so all one can do is take it back. */
export const askAboutWaitingRow = (
  rowIds: string | readonly string[],
  label: string,
  onRemoved?: () => void,
) =>
  Alert.alert(label, translate("offline.waitingBody"), [
    {
      text: translate("common.remove"),
      style: "destructive",
      onPress: () =>
        void Promise.all([rowIds].flat().map((rowId) => removeWaitingRow(rowId))).then(onRemoved),
    },
    { text: translate("offline.keep"), style: "cancel" },
  ]);
