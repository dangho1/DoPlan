export type ChatMediaItem = {
  id: string;
  created_at: string | null;
  sender_id: string;
  attachment_url: string;
  attachment_type: string | null;
  attachment_name: string | null;
};

/**
 * Photos and files sent in a chat. Voice messages are left out: they belong to
 * the conversation and mean nothing in a list of files.
 */
export function splitChatMedia<T extends Pick<ChatMediaItem, "attachment_type">>(
  items: T[],
): { photos: T[]; files: T[] } {
  const photos: T[] = [];
  const files: T[] = [];
  for (const item of items) {
    const type = item.attachment_type ?? "";
    if (type.startsWith("image/")) photos.push(item);
    else if (!type.startsWith("audio/")) files.push(item);
  }
  return { photos, files };
}

/** Consecutive items from the same calendar month, in the order given. */
export function groupByMonth<T extends Pick<ChatMediaItem, "created_at">>(
  items: T[],
): { key: string; date: Date; items: T[] }[] {
  const groups: { key: string; date: Date; items: T[] }[] = [];
  for (const item of items) {
    const date = new Date(item.created_at ?? 0);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, date, items: [item] });
  }
  return groups;
}
