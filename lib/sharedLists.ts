import type { Todo } from "./todos";

export type SharedListItem = { id: string; title: string; done: boolean; done_by: string | null };

/** A to-do done together with others, not about a child, with things to tick off if you like. */
export type SharedList = {
  id: string;
  title: string;
  notes: string | null;
  start_date: string;
  due_date: string;
  /** Only for one with nothing on it; otherwise it is done when all of it is. */
  done: boolean;
  done_by: string | null;
  created_at: string;
  /** May change its name, who it is shared with, and delete it. */
  is_owner: boolean;
  /** Picked by name. Others see it because it was sent in a chat they are in. */
  is_member: boolean;
  /** Sent in a chat. */
  in_chat: boolean;
  member_ids: string[];
  /** Everyone who sees it. */
  people: { user_id: string; name: string | null }[];
  items: SharedListItem[];
};

export const MAX_ITEM_LENGTH = 120;

/** One thing for each line, also when it was pasted with dots or dashes in front. */
export const itemsFromText = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•–]\s+|\[[ x]?\]\s*)/i, "").trim().slice(0, MAX_ITEM_LENGTH))
    .filter(Boolean);

export const countDone = (items: readonly SharedListItem[]) =>
  items.filter(({ done }) => done).length;

/**
 * What a card in a chat has room for: all of it in its own order, or, when it is
 * too long, what is left to do.
 */
export function itemsForCard(items: readonly SharedListItem[], room: number) {
  if (items.length <= room) return [...items];
  const left = items.filter(({ done }) => !done);
  return (left.length > 0 ? left : items).slice(0, room);
}

export const isListDone = ({ items, done }: Pick<SharedList, "items" | "done">) =>
  items.length > 0 ? countDone(items) === items.length : done;

/** The same reminders, and the same words for the days left, as any other to-do. */
export const listAsTodo = (list: SharedList): Todo => ({
  id: list.id,
  child_id: null,
  title: list.title,
  notes: list.notes,
  start_date: list.start_date,
  due_date: list.due_date,
  status: isListDone(list) ? "done" : countDone(list.items) > 0 ? "started" : "open",
  status_by: null,
  status_at: null,
  created_by: null,
  created_at: list.created_at,
  visible_to: null,
});

/** Those with something left first, the soonest due on top. */
export const sortLists = (lists: readonly SharedList[]) =>
  [...lists].sort(
    (a, b) =>
      Number(isListDone(a)) - Number(isListDone(b)) ||
      a.due_date.localeCompare(b.due_date) ||
      b.created_at.localeCompare(a.created_at),
  );
