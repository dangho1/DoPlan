import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  REACTION_EMOJIS,
  applyReaction,
  parseReactions,
  reactionForUser,
  summarizeReactions,
} from "../lib/chat/reactions";

describe("chat reactions", () => {
  test("ignores malformed JSONB values", () => {
    assert.deepEqual(parseReactions(null), {});
    assert.deepEqual(parseReactions([]), {});
    assert.deepEqual(parseReactions("❤️"), {});
    assert.deepEqual(parseReactions({ a: 1, b: "", c: "❤️" }), { c: "❤️" });
  });

  test("toggles the current user's reaction without touching other users", () => {
    const start = { other: "😂" };
    const liked = applyReaction(start, "me", "❤️");
    assert.deepEqual(liked, { other: "😂", me: "❤️" });
    assert.equal(reactionForUser(liked, "me"), "❤️");

    const cleared = applyReaction(liked, "me", null);
    assert.deepEqual(cleared, { other: "😂" });
    assert.equal(reactionForUser(cleared, "me"), null);
  });

  test("switching emoji replaces the previous one instead of stacking", () => {
    const liked = applyReaction({}, "me", "👍");
    const laughed = applyReaction(liked, "me", "😂");
    assert.deepEqual(laughed, { me: "😂" });
  });

  test("groups by emoji with the most popular first", () => {
    const summary = summarizeReactions({
      a: "❤️",
      b: "❤️",
      c: "😂",
      d: "🎉",
    });
    assert.deepEqual(
      summary.map(({ emoji, count }) => ({ emoji, count })),
      [
        { emoji: "❤️", count: 2 },
        { emoji: "😂", count: 1 },
        { emoji: "🎉", count: 1 },
      ],
    );
  });

  test("every offered reaction is grouped in the on-screen order", () => {
    const summary = summarizeReactions(
      Object.fromEntries(REACTION_EMOJIS.map((emoji, index) => [`u${index}`, emoji])),
    );
    assert.deepEqual(
      summary.map(({ emoji }) => emoji),
      [...REACTION_EMOJIS],
    );
  });
});
