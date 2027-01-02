import { splitChats, type ChatIdentity } from "./mainChat";

/** What the buttons above the chats can narrow the list to. */
export type ChatFilter = "all" | "unread" | "main" | "others";

type ListedChat = ChatIdentity & { unread_count?: number | null };

/** A group has more than two people. */
export const isGroupChat = (chat: Pick<ListedChat, "participant_ids">) =>
  chat.participant_ids.length > 2;

function filtered<T extends ListedChat>(chats: T[], filter: ChatFilter, userId: string): T[] {
  if (filter === "all") return chats;
  if (filter === "unread") return chats.filter((chat) => (chat.unread_count ?? 0) > 0);
  // One main chat between two people. Everything else is a chat with a title.
  return splitChats(chats, userId)[filter];
}

/** One list: the pinned chats first, then the rest. The order is kept in both. */
export function listChats<T extends ListedChat>(
  chats: T[],
  filter: ChatFilter,
  userId: string,
  pinnedIds: readonly string[] = [],
): T[] {
  const shown = filtered(chats, filter, userId);
  const isPinned = (chat: T) => pinnedIds.includes(chat.id);
  return [...shown.filter(isPinned), ...shown.filter((chat) => !isPinned(chat))];
}

/** The filters worth a button: with only main chats there is nothing to tell apart. */
export const chatFilters = (chats: ListedChat[], userId: string): ChatFilter[] =>
  splitChats(chats, userId).others.length > 0
    ? ["all", "unread", "main", "others"]
    : ["all", "unread"];
