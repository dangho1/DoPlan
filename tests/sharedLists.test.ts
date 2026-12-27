import assert from "node:assert/strict";
import test from "node:test";
import { itemsForCard, itemsFromText, sortLists, type SharedList } from "../lib/sharedLists";

const item = (id: string, done = false) => ({ id, title: id, done, done_by: null });
const list = (id: string, created_at: string, items = [item("x")]): SharedList => ({
  id,
  title: id,
  created_at,
  is_owner: true,
  is_member: true,
  member_ids: [],
  people: [],
  items,
});

test("each line becomes one thing, without dots or dashes", () => {
  assert.deepEqual(itemsFromText("Mjölk\n\n - Bröd\n• Ost\n[ ] Kaffe\n-5 grader\n"), [
    "Mjölk",
    "Bröd",
    "Ost",
    "Kaffe",
    "-5 grader",
  ]);
  assert.equal(itemsFromText("a".repeat(300))[0].length, 120);
});

test("a short list is shown whole, a long one with what is left", () => {
  assert.deepEqual(itemsForCard([item("a", true), item("b")], 2).map(({ id }) => id), ["a", "b"]);
  assert.deepEqual(
    itemsForCard([item("a", true), item("b"), item("c"), item("d")], 2).map(({ id }) => id),
    ["b", "c"],
  );
  assert.equal(itemsForCard([item("a", true), item("b", true), item("c", true)], 2).length, 2);
});

test("finished lists come last, an empty one is not finished", () => {
  const sorted = sortLists([
    list("done", "2026-12-03", [item("a", true)]),
    list("old", "2026-12-01"),
    list("empty", "2026-12-02", []),
  ]);
  assert.deepEqual(sorted.map(({ id }) => id), ["empty", "old", "done"]);
});
