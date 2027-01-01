import assert from "node:assert/strict";
import { test } from "node:test";
import { notRemoved, removeLater, removeNow, withoutRemoved } from "../lib/removals";

const rows = [{ id: "a" }, { id: "b" }];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("what is taken away is hidden at once and deleted a moment later", async () => {
  let deleted = 0;
  const undo = removeLater(["a"], async () => void deleted++, 20);
  assert.deepEqual(notRemoved(rows), [{ id: "b" }]);
  assert.equal(deleted, 0);
  await pause(50);
  assert.equal(deleted, 1);
  assert.equal(undo(), false);
  assert.deepEqual(notRemoved(rows), [{ id: "b" }]);
});

test("undone in time it is back and never deleted", async () => {
  let deleted = 0;
  const undo = removeLater(["c"], async () => void deleted++, 20);
  assert.equal(undo(), true);
  assert.equal(undo(), false);
  await pause(50);
  assert.equal(deleted, 0);
  assert.deepEqual(notRemoved([{ id: "c" }]), [{ id: "c" }]);
});

test("leaving the app deletes it right away, and only once", async () => {
  let deleted = 0;
  removeLater(["d"], async () => void deleted++, 20);
  await removeNow();
  assert.equal(deleted, 1);
  await pause(50);
  assert.equal(deleted, 1);
});

test("lists inside what a page keeps are cleaned too, and the rest is left alone", () => {
  removeLater(["e"], async () => undefined, 1);
  const month = { events: [{ id: "e" }, { id: "f" }], names: ["x"], guardians: { e: 1 } };
  assert.deepEqual(withoutRemoved(month), { events: [{ id: "f" }], names: ["x"], guardians: { e: 1 } });
  const other = { events: [{ id: "f" }] };
  assert.equal(withoutRemoved(other), other);
  assert.equal(withoutRemoved(null), null);
});
