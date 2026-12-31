import { formatLocalDateKey } from "@/lib/calendar/utils";

/** The messages that are the first of their day, and that day as a date key. */
export function firstOfDays(
  messages: readonly { id: string; created_at: string | null }[],
): Map<string, string> {
  const first = new Map<string, string>();
  let before = "";
  for (const { id, created_at } of messages) {
    const at = new Date(created_at ?? "");
    if (Number.isNaN(at.getTime())) continue;
    const day = formatLocalDateKey(at);
    if (day !== before) first.set(id, day);
    before = day;
  }
  return first;
}
