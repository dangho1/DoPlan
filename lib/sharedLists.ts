export type SharedListItem = { id: string; title: string; done: boolean; done_by: string | null };

/** Things to tick off together, not about a child and without days. */
export type SharedList = {
  id: string;
  title: string;
  created_at: string;
  /** May change its name, who it is shared with, and delete it. */
  is_owner: boolean;
  /** Picked by name. Others see it because it was sent in a chat they are in. */
  is_member: boolean;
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

/** Those with something left first, the newest on top. */
export const sortLists = (lists: readonly SharedList[]) => {
  const finished = ({ items }: SharedList) => items.length > 0 && countDone(items) === items.length;
  return [...lists].sort(
    (a, b) =>
      Number(finished(a)) - Number(finished(b)) || b.created_at.localeCompare(a.created_at),
  );
};
