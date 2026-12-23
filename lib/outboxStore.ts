import { createOverrideRequest, type NewOverrideRequest } from "@/lib/calendar/custodyRequestsApi";
import { isOffline } from "@/lib/network";
import {
  isAlreadySaved,
  isConnectionError,
  newId,
  sendWaiting,
  withoutRow,
  type OutboxItem,
  type OutboxRow,
  type OutboxTable,
} from "@/lib/outbox";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** How long to wait for an answer before keeping something for later. */
const ANSWER_LIMIT_MS = 12_000;

const storageKey = (userId: string) => `doplan-outbox-${userId}`;

let owner: string | null = null;
let items: OutboxItem[] = [];
let opening: Promise<void> = Promise.resolve();
let sending: Promise<void> | null = null;
let onSent: (table: OutboxTable) => Promise<unknown> = async () => undefined;
const listeners = new Set<() => void>();

export const getOutbox = () => items;
export const subscribeToOutbox = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

async function update(next: OutboxItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
  if (owner) await AsyncStorage.setItem(storageKey(owner), JSON.stringify(next));
}

/** Each account has its own, so nothing is ever sent as somebody else. */
export function openOutbox(userId: string, refresh: (table: OutboxTable) => Promise<unknown>) {
  onSent = refresh;
  if (owner === userId) return opening;
  owner = userId;
  items = [];
  opening = AsyncStorage.getItem(storageKey(userId))
    .then((stored) => {
      if (owner !== userId || !stored) return;
      items = [...(JSON.parse(stored) as OutboxItem[]).filter((item) => !item.sent), ...items];
      listeners.forEach((listener) => listener());
    })
    .catch(() => undefined);
  return opening;
}

async function withLimit<T>(work: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error("No answer"), { name: "TimeoutError" })),
      ANSWER_LIMIT_MS,
    );
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function insertRows(table: OutboxTable, rows: OutboxRow[], userId: string) {
  if (table === "custody_override_requests") {
    // Replaces your own earlier question about the same day.
    for (const row of rows) {
      await createOverrideRequest(row as unknown as NewOverrideRequest, userId);
    }
    return;
  }
  const { error } = await supabase.from(table).insert(rows as never);
  if (error) throw error;
}

const enqueue = async (table: OutboxTable, rows: OutboxRow[], label: string) =>
  update([...items, { id: newId(), table, rows, label, createdAt: new Date().toISOString() }]);

/**
 * Saves new rows, or keeps them on the phone until there is internet. Throws
 * only when the server got them and said no.
 */
export async function saveOrQueue(
  userId: string,
  table: OutboxTable,
  rows: OutboxRow[],
  label: string,
  insert: () => PromiseLike<unknown> = () => insertRows(table, rows, userId),
): Promise<"sent" | "queued"> {
  if (owner !== userId) throw new Error("outbox: not open for this account");
  await opening;
  // Behind what already waits, or a new message would arrive before an older one.
  const waiting = items.some((item) => item.table === table && !item.sent && !item.failed);
  if (isOffline() || waiting) {
    await enqueue(table, rows, label);
    void sendOutbox();
    return "queued";
  }
  try {
    await withLimit(insert());
    return "sent";
  } catch (error) {
    if (isAlreadySaved(error)) return "sent";
    if (!isConnectionError(error)) throw error;
    await enqueue(table, rows, label);
    return "queued";
  }
}

/** Sends everything that waits. Safe to call at any time. */
export function sendOutbox(): Promise<void> {
  sending ??= run().finally(() => {
    sending = null;
  });
  return sending;
}

async function run() {
  await opening;
  const userId = owner;
  if (!userId || isOffline() || !items.some((item) => !item.sent && !item.failed)) return;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== userId) return;

  await sendWaiting(
    items,
    async (item) => {
      // It may have been taken back, or the account changed, while others were sent.
      const current = items.find((other) => other.id === item.id);
      if (owner !== userId || !current) return;
      await withLimit(insertRows(current.table, current.rows, userId));
    },
    async (id, result) => {
      if (owner !== userId) return;
      await update(
        items.map((item) =>
          item.id === id ? { ...item, [result === "sent" ? "sent" : "failed"]: true } : item,
        ),
      );
    },
  );

  const sent = items.filter((item) => item.sent);
  if (sent.length === 0 || owner !== userId) return;
  await Promise.all([...new Set(sent.map((item) => item.table))].map(onSent)).catch(() => undefined);
  if (owner === userId) await update(items.filter((item) => !sent.some(({ id }) => id === item.id)));
}

export const removeWaitingRow = (rowId: string) => update(withoutRow(items, rowId));
export const removeWaitingItem = (id: string) =>
  update(items.filter((item) => item.id !== id || item.sent));
export const retryWaitingItem = async (id: string) => {
  await update(items.map((item) => (item.id === id ? { ...item, failed: false } : item)));
  await sendOutbox();
};
