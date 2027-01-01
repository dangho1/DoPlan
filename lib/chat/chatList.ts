/** What the buttons above the chats can narrow the list to. */
export type ChatFilter = "all" | "unread" | "groups" | "topics";

type ListedChat = {
  id: string;
  title: string | null;
  participant_ids: readonly string[];
  unread_count?: number | null;
};

/** A group has more than two people. */
export const isGroupChat = (chat: Pick<ListedChat, "participant_ids">) =>
  chat.participant_ids.length > 2;

const FITS: Record<ChatFilter, (chat: ListedChat) => boolean> = {
  all: () => true,
  unread: (chat) => (chat.unread_count ?? 0) > 0,
  groups: isGroupChat,
  // Named, but no group: about one thing with one person.
  topics: (chat) => !isGroupChat(chat) && !!chat.title?.trim(),
};

/** One list: the pinned chats first, then the rest. The order is kept in both. */
export function listChats<T extends ListedChat>(
  chats: T[],
  filter: ChatFilter,
  pinnedIds: readonly string[] = [],
): T[] {
  const shown = chats.filter(FITS[filter]);
  const isPinned = (chat: T) => pinnedIds.includes(chat.id);
  return [...shown.filter(isPinned), ...shown.filter((chat) => !isPinned(chat))];
}

/** The filters worth a button. Groups and topics only once there are any. */
export const chatFilters = (chats: ListedChat[]): ChatFilter[] => [
  "all",
  "unread",
  ...(["groups", "topics"] as const).filter((filter) => chats.some(FITS[filter])),
];
