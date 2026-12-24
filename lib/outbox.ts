/**
 * What was added without internet and waits to be sent. Everything gets its id
 * on the phone, so sending the same thing twice can never save it twice.
 */
export type OutboxTable =
  | "calendar_events"
  | "recurring_activities"
  | "messages"
  | "expenses"
  | "contacts"
  | "custody_override_requests"
  | "todos";

export type OutboxRow = { id: string } & Record<string, unknown>;

export type OutboxItem = {
  id: string;
  table: OutboxTable;
  rows: OutboxRow[];
  /** What it is, in the user's words. */
  label: string;
  createdAt: string;
  /** Saved on the server; stays until the lists have been loaded again. */
  sent?: boolean;
  /** The server said no. Trying again by itself would not help. */
  failed?: boolean;
};

export const newId = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (letter) => {
    const value = Math.floor(Math.random() * 16);
    return (letter === "x" ? value : (value & 3) | 8).toString(16);
  });

/** Never reached the server, or came with a sign-in that has to be renewed first. */
export const isConnectionError = (error: unknown): boolean => {
  const { message = "", code = "", name = "" } = (error ?? {}) as {
    message?: string;
    code?: string;
    name?: string;
  };
  return (
    /network request (failed|timed out)|failed to fetch|fetch failed|network connection|jwt expired/i.test(
      message,
    ) ||
    code === "PGRST303" ||
    name === "AuthRetryableFetchError" ||
    name === "TimeoutError"
  );
};

/** The first try did arrive, only its answer was lost. */
export const isAlreadySaved = (error: unknown): boolean => {
  const { message = "", code } = (error ?? {}) as { message?: string; code?: string };
  return code === "23505" && message.includes("_pkey");
};

/**
 * Sends what waits, oldest first and one at a time so messages keep their
 * order. Stops at the first connection error and leaves the rest for later.
 */
export async function sendWaiting(
  items: readonly OutboxItem[],
  send: (item: OutboxItem) => Promise<void>,
  settle: (id: string, result: "sent" | "failed") => Promise<void>,
): Promise<void> {
  for (const item of items) {
    if (item.sent || item.failed) continue;
    try {
      await send(item);
    } catch (error) {
      if (isConnectionError(error)) return;
      if (!isAlreadySaved(error)) {
        await settle(item.id, "failed");
        continue;
      }
    }
    await settle(item.id, "sent");
  }
}

/** Takes one row out, and the item with it when that was the last one. */
export const withoutRow = (items: readonly OutboxItem[], rowId: string): OutboxItem[] =>
  items.flatMap((item) => {
    if (item.sent || !item.rows.some((row) => row.id === rowId)) return [item];
    const rows = item.rows.filter((row) => row.id !== rowId);
    return rows.length > 0 ? [{ ...item, rows }] : [];
  });
