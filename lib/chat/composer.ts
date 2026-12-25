/** Sent with one tap when nothing has been written. */
export const THUMB = "👍";

/** What the smiley in the message field offers. The most useful ones first. */
export const COMPOSER_EMOJIS = [
  "😀", "😂", "😊", "😍", "🥰", "😘", "😉", "😎",
  "🤔", "😅", "🙄", "😴", "😢", "😭", "😡", "🤒",
  "👍", "👎", "👌", "👏", "🙏", "💪", "👋", "🤗",
  "❤️", "🎉", "🎂", "🎁", "🎄", "⭐", "🔥", "✅",
  "🏠", "🚗", "🚌", "🏫", "🎒", "📚", "⏰", "📅",
  "⚽", "🏊", "🚲", "🎮", "🍕", "🍦", "🐶", "☀️",
] as const;

export type TextSelection = { start: number; end: number };

/** Puts `added` where the cursor is, in place of whatever is selected. */
export function insertAt(
  text: string,
  added: string,
  selection: TextSelection | null,
): { text: string; cursor: number } {
  const start = Math.min(selection?.start ?? text.length, text.length);
  const end = Math.min(Math.max(selection?.end ?? start, start), text.length);
  return {
    text: text.slice(0, start) + added + text.slice(end),
    cursor: start + added.length,
  };
}
