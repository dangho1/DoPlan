/** Someone who left a chat, was removed from it, or has deleted their account. */
export type Departure = {
  user_id: string;
  name: string | null;
  at: string;
  kind: "left" | "removed" | "deleted";
};

export const DEPARTURE_TEXT = {
  left: "chat.hasLeft",
  removed: "chat.wasRemoved",
  deleted: "chat.accountDeleted",
} as const;

/**
 * `conversations.departures` from the database. Null when the database does not
 * have the column yet (`chat_leave.sql`), which means that leaving a two-person
 * chat only hides it.
 */
export function readDepartures(value: unknown): Departure[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .filter(
      (item): item is Departure =>
        !!item &&
        typeof item === "object" &&
        typeof item.user_id === "string" &&
        typeof item.at === "string" &&
        !Number.isNaN(Date.parse(item.at)),
    )
    .map((item): Departure => ({
      user_id: item.user_id,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : null,
      at: item.at,
      kind: item.kind === "removed" || item.kind === "deleted" ? item.kind : "left",
    }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Where each departure belongs in the chat: above the first message written
 * after it, or last. With `hasOlder` the chat has more messages than those
 * loaded, so what happened before the first one waits until they are loaded.
 */
export function placeDepartures(
  messages: { id: string; created_at: string | null }[],
  departures: Departure[],
  hasOlder: boolean,
): { before: Map<string, Departure[]>; last: Departure[] } {
  const before = new Map<string, Departure[]>();
  const last: Departure[] = [];
  for (const departure of departures) {
    const time = Date.parse(departure.at);
    const index = messages.findIndex(
      (message) => !!message.created_at && Date.parse(message.created_at) > time,
    );
    if (index < 0) {
      last.push(departure);
    } else if (index > 0 || !hasOlder) {
      const { id } = messages[index];
      before.set(id, [...(before.get(id) ?? []), departure]);
    }
  }
  return { before, last };
}
