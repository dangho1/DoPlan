import assert from "node:assert/strict";
import { test } from "node:test";
import { addRecent, matchesSearch } from "../lib/chat/chatSearch";

test("the latest search is first and only there once", () => {
  assert.deepEqual(addRecent(["a", "b", "c"], "c"), ["c", "a", "b"]);
});

test("only the last eight searches are kept", () => {
  const recent = ["1", "2", "3", "4", "5", "6", "7", "8"];
  assert.deepEqual(addRecent(recent, "9"), ["9", "1", "2", "3", "4", "5", "6", "7"]);
});

test("a search finds part of a name, a username and Swedish capitals", () => {
  assert.equal(matchesSearch(" åsa ", ["ÅSA Lund"]), true);
  assert.equal(matchesSearch("@andy", [null, "andytsai"]), true);
  assert.equal(matchesSearch("kim", ["Andy", undefined]), false);
  assert.equal(matchesSearch("", ["Andy"]), true);
});
