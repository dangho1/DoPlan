import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CHAT_THEMES, getChatTheme, resolveChatTheme } from "../constants/ChatThemes";

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("chat themes", () => {
  test("keys are unique and satisfy the database format check", () => {
    const keys = CHAT_THEMES.map((theme) => theme.key);
    assert.equal(new Set(keys).size, keys.length);
    for (const key of keys) assert.match(key, /^[a-z0-9_-]{1,32}$/);
  });

  test("text on your own bubble is readable in light and dark mode", () => {
    for (const theme of CHAT_THEMES) {
      for (const mode of ["light", "dark"] as const) {
        const { bubble, onBubble } = theme[mode];
        assert.ok(
          contrast(bubble, onBubble) >= 4.5,
          `${theme.key} ${mode} bubble contrast ${contrast(bubble, onBubble).toFixed(2)}`,
        );
      }
    }
  });

  test("every theme has an English and a Swedish name", () => {
    for (const theme of CHAT_THEMES) {
      assert.ok(theme.name.en.length > 0 && theme.name.sv.length > 0);
    }
  });

  test("no key, an unknown key or a removed preset means the default look", () => {
    assert.equal(getChatTheme(null), null);
    assert.equal(getChatTheme(undefined), null);
    assert.equal(getChatTheme("retired-preset"), null);
    assert.equal(resolveChatTheme("retired-preset", false), null);
  });

  test("resolves the palette for the current colour scheme", () => {
    const ocean = getChatTheme("ocean");
    assert.ok(ocean);
    assert.deepEqual(resolveChatTheme("ocean", false), ocean.light);
    assert.deepEqual(resolveChatTheme("ocean", true), ocean.dark);
  });
});
