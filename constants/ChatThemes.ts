/**
 * Chat themes (DOP-137): a tinted background and the colour of your own
 * bubbles, chosen per conversation and shared by everyone in it. The key is
 * what is stored in `conversations.theme`; NULL / an unknown key is the
 * default look (the app's own colours), so adding a preset needs no migration.
 *
 * `onBubble` is always white: every bubble colour below keeps at least 4.5:1
 * contrast with it in both light and dark mode (tests/chatThemes.test.ts).
 */

export interface ChatThemeColors {
  /** Tint behind the messages and the composer. */
  background: string;
  /** Your own message bubbles. */
  bubble: string;
  /** Text on your own bubbles. */
  onBubble: string;
}

export interface ChatTheme {
  key: string;
  name: { en: string; sv: string };
  light: ChatThemeColors;
  dark: ChatThemeColors;
}

const WHITE = "#FFFFFF";

export const CHAT_THEMES: readonly ChatTheme[] = [
  {
    key: "ocean",
    name: { en: "Ocean", sv: "Hav" },
    light: { background: "#E8F1F8", bubble: "#1F6FB2", onBubble: WHITE },
    dark: { background: "#0D1822", bubble: "#2B78BC", onBubble: WHITE },
  },
  {
    key: "rose",
    name: { en: "Rose", sv: "Ros" },
    light: { background: "#FAECEF", bubble: "#B03A5B", onBubble: WHITE },
    dark: { background: "#21121A", bubble: "#B8456A", onBubble: WHITE },
  },
  {
    key: "sunset",
    name: { en: "Sunset", sv: "Solnedgång" },
    light: { background: "#FAEFE6", bubble: "#B0501A", onBubble: WHITE },
    dark: { background: "#20150E", bubble: "#B85A22", onBubble: WHITE },
  },
  {
    key: "lavender",
    name: { en: "Lavender", sv: "Lavendel" },
    light: { background: "#EFEBF8", bubble: "#6A4FB0", onBubble: WHITE },
    dark: { background: "#171322", bubble: "#7458BC", onBubble: WHITE },
  },
  {
    key: "forest",
    name: { en: "Forest", sv: "Skog" },
    light: { background: "#E8F3EC", bubble: "#2E7D4F", onBubble: WHITE },
    dark: { background: "#0F1A14", bubble: "#2F7F52", onBubble: WHITE },
  },
  {
    key: "graphite",
    name: { en: "Graphite", sv: "Grafit" },
    light: { background: "#EEF0F2", bubble: "#4A5560", onBubble: WHITE },
    dark: { background: "#14181B", bubble: "#566370", onBubble: WHITE },
  },
];

/** The theme for a stored key, or `null` for the default look. */
export const getChatTheme = (key: string | null | undefined): ChatTheme | null =>
  CHAT_THEMES.find((theme) => theme.key === key) ?? null;

/** Colours to paint with, or `null` to keep the app's own colours. */
export const resolveChatTheme = (
  key: string | null | undefined,
  isDark: boolean,
): ChatThemeColors | null => {
  const theme = getChatTheme(key);
  if (!theme) return null;
  return isDark ? theme.dark : theme.light;
};
