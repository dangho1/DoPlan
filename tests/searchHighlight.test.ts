import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { splitMatches } from "../lib/chat/searchHighlight";

describe("splitMatches", () => {
  test("marks every hit, ignoring case", () => {
    assert.deepEqual(splitMatches("Pizza tonight? pizza!", "PIZZA"), [
      { text: "Pizza", match: true },
      { text: " tonight? ", match: false },
      { text: "pizza", match: true },
      { text: "!", match: false },
    ]);
  });

  test("keeps the text whole when nothing matches or the search is empty", () => {
    assert.deepEqual(splitMatches("Hello", "bye"), [{ text: "Hello", match: false }]);
    assert.deepEqual(splitMatches("Hello", "  "), [{ text: "Hello", match: false }]);
  });

  test("handles Swedish letters and trims the search", () => {
    assert.deepEqual(splitMatches("Hämta på förskolan", " FÖR "), [
      { text: "Hämta på ", match: false },
      { text: "för", match: true },
      { text: "skolan", match: false },
    ]);
  });
});
