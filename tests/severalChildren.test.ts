import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sharedGuardianIds, toggleChild, toggleShownChild } from "../lib/calendar/severalChildren";

describe("choosing several children", () => {
  test("adds and removes, but keeps the last one", () => {
    assert.deepEqual(toggleChild([], "a"), ["a"]);
    assert.deepEqual(toggleChild(["a"], "b"), ["a", "b"]);
    assert.deepEqual(toggleChild(["a", "b"], "a"), ["b"]);
    assert.deepEqual(toggleChild(["b"], "b"), ["b"]);
  });

  test("the calendar shows the chosen ones, and all of them when none is", () => {
    const all = ["a", "b", "c"];
    assert.deepEqual(toggleShownChild([], "a", all), ["a"]);
    assert.deepEqual(toggleShownChild(["a"], "b", all), ["a", "b"]);
    assert.deepEqual(toggleShownChild(["a", "b"], "a", all), ["b"]);
    assert.deepEqual(toggleShownChild(["b"], "b", all), []);
    assert.deepEqual(toggleShownChild(["a", "b"], "c", all), []);
  });

  test("offers only guardians all of them have", () => {
    assert.deepEqual(sharedGuardianIds([["mum", "dad", "me"], ["me", "aunt"]]), ["me"]);
    assert.deepEqual(sharedGuardianIds([["mum", "dad"]]), ["mum", "dad"]);
    assert.deepEqual(sharedGuardianIds([["mum"], ["dad"]]), []);
    assert.deepEqual(sharedGuardianIds([]), []);
  });
});
