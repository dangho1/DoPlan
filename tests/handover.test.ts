import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findHandover, isMoreHandover, splitHandovers } from "../lib/calendar/handover";

describe("handover days", () => {
  test("only days that change hands show two people", () => {
    const week = [["a"], ["a"], ["b"], ["b"], ["b"], [], ["a"]];
    assert.deepEqual(splitHandovers(week, ["b"]), [
      ["b", "a"], ["a"], ["a", "b"], ["b"], ["b"], [], ["a"],
    ]);
    assert.deepEqual(splitHandovers([["a"]], []), [["a"]]);
  });

  test("the example is a school day when there is one", () => {
    const week = [["a"], ["a"], ["a"], ["a"], ["a"], ["b"], ["b"]];
    assert.equal(findHandover([...week, ...week]), 7);
    assert.equal(findHandover(week), 5);
    assert.equal(findHandover([["a"], ["a", "b"], ["b"]]), -1);
  });

  test("knows which choices sit behind the button", () => {
    assert.equal(isMoreHandover("activity"), true);
    assert.equal(isMoreHandover("schoolEnd"), false);
    assert.equal(isMoreHandover("none"), false);
  });
});
