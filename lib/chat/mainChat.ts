/** What decides whether a chat is the main one between two people. */
export type ChatIdentity = {
  id: string;
  title: string | null;
  participant_ids: string[];
  created_at: string | null;
};

const createdAt = (chat: ChatIdentity) => (chat.created_at ? Date.parse(chat.created_at) : Infinity);

/** Two people and no name. A named chat is about a topic, not everything. */
const canBeMain = (chat: ChatIdentity) =>
  chat.participant_ids.length === 2 && !chat.title?.trim();

/**
 * The main chat between two people. Several unnamed chats can exist from before,
 * so the oldest counts: both people then get the same one.
 */
export function findMainChat<T extends ChatIdentity>(
  chats: T[],
  userId: string,
  otherId: string,
): T | undefined {
  return chats
    .filter(
      (chat) =>
        canBeMain(chat) &&
        chat.participant_ids.includes(userId) &&
        chat.participant_ids.includes(otherId),
    )
    .sort((a, b) => createdAt(a) - createdAt(b) || a.id.localeCompare(b.id))[0];
}

/** Splits the chats into the pinned, one main chat per person and the rest, order kept. */
export function splitChats<T extends ChatIdentity>(
  chats: T[],
  userId: string,
  pinnedIds: string[] = [],
): { pinned: T[]; main: T[]; others: T[] } {
  const isMain = (chat: T) => {
    const otherId = chat.participant_ids.find((id) => id !== userId);
    return !!otherId && findMainChat(chats, userId, otherId)?.id === chat.id;
  };
  const isPinned = (chat: T) => pinnedIds.includes(chat.id);
  const rest = chats.filter((chat) => !isPinned(chat));
  return {
    pinned: chats.filter(isPinned),
    // Compared with every chat, so that pinning one does not make another the main one.
    main: rest.filter(isMain),
    others: rest.filter((chat) => !isMain(chat)),
  };
}

/** How many group chats someone can start without Pro. */
export const FREE_GROUPS = 1;

/**
 * Whether one more group chat goes past the free plan. Only those you started
 * count, so being added to somebody else's never uses up your own.
 */
export const moreGroupsNeedPro = (
  chats: readonly { participant_ids: readonly string[]; created_by?: string | null }[],
  userId: string,
): boolean =>
  chats.filter((chat) => chat.participant_ids.length > 2 && chat.created_by === userId).length >=
  FREE_GROUPS;
