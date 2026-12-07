/**
 * Helpers for iMessage-style message reactions (DOP-152).
 *
 * A message stores one emoji per user in `messages.reactions`:
 * `{ "<user-id>": "❤️" }`. These helpers keep the parsing and grouping logic
 * out of the chat screen so it can be unit tested.
 */

/** The reactions offered in the long-press sheet, in display order. */
export const REACTION_EMOJIS = [
  "❤️",
  "😂",
  "😮",
  "😢",
  "😡",
  "👍",
] as const;

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];
export type ReactionMap = Record<string, string>;

export type ReactionSummary = {
  emoji: string;
  count: number;
  userIds: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Turn the JSONB column into a clean `{ userId: emoji }` map. */
export function parseReactions(value: unknown): ReactionMap {
  if (!isRecord(value)) return {};

  const reactions: ReactionMap = {};
  for (const [userId, emoji] of Object.entries(value)) {
    if (typeof emoji === "string" && emoji.length > 0) {
      reactions[userId] = emoji;
    }
  }
  return reactions;
}

/** The emoji this user picked, or null when they have not reacted. */
export function reactionForUser(
  value: unknown,
  userId: string | null | undefined,
): string | null {
  if (!userId) return null;
  return parseReactions(value)[userId] ?? null;
}

/**
 * Apply or clear one user's reaction. `emoji === null` removes their reaction.
 * Mirrors what `set_message_reaction` does in the database so the UI can update
 * optimistically.
 */
export function applyReaction(
  value: unknown,
  userId: string,
  emoji: string | null,
): ReactionMap {
  const reactions = parseReactions(value);
  if (emoji) reactions[userId] = emoji;
  else delete reactions[userId];
  return reactions;
}

/**
 * Group reactions for the chips under a bubble. Ties are ordered by the
 * on-screen emoji list so the row does not jump around between renders.
 */
export function summarizeReactions(value: unknown): ReactionSummary[] {
  const reactions = parseReactions(value);
  const groups = new Map<string, string[]>();

  for (const [userId, emoji] of Object.entries(reactions)) {
    const users = groups.get(emoji);
    if (users) users.push(userId);
    else groups.set(emoji, [userId]);
  }

  const order = new Map<string, number>(
    REACTION_EMOJIS.map((emoji, index) => [emoji, index]),
  );

  return Array.from(groups.entries())
    .map(([emoji, userIds]) => ({ emoji, count: userIds.length, userIds }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aOrder = order.get(a.emoji) ?? Number.MAX_SAFE_INTEGER;
      const bOrder = order.get(b.emoji) ?? Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.emoji.localeCompare(b.emoji);
    });
}
