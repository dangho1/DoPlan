import assert from "node:assert/strict";
import test from "node:test";
import { COMPOSER_EMOJIS, insertAt } from "../lib/chat/composer";

test("an emoji lands where the cursor is", () => {
  assert.deepEqual(insertAt("Hej då", "👋", { start: 3, end: 3 }), { text: "Hej👋 då", cursor: 5 });
  assert.deepEqual(insertAt("Hej", "👋", null), { text: "Hej👋", cursor: 5 });
  assert.deepEqual(insertAt("Hej då", "👋", { start: 0, end: 3 }), { text: "👋 då", cursor: 2 });
});

test("a cursor from a longer text ends up last", () => {
  assert.deepEqual(insertAt("Hi", "👍", { start: 9, end: 9 }), { text: "Hi👍", cursor: 4 });
});

test("no emoji is offered twice", () => {
  assert.equal(new Set(COMPOSER_EMOJIS).size, COMPOSER_EMOJIS.length);
});
