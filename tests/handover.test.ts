import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addHandoverToNote, findHandover, isMoreHandover, splitHandovers } from "../lib/calendar/handover";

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

describe("addHandoverToNote", () => {
  test("goes first and replaces an earlier choice", () => {
    const once = addHandoverToNote("Pack skates", "Hands over:", "after school");
    assert.equal(once, "Hands over: after school\nPack skates");
    assert.equal(
      addHandoverToNote(once, "Hands over:", "at 17:00"),
      "Hands over: at 17:00\nPack skates",
    );
  });

  test("without a choice the note is as written", () => {
    assert.equal(addHandoverToNote(" Pack skates ", "Hands over:", null), "Pack skates");
    assert.equal(addHandoverToNote("", "Hands over:", null), "");
  });
});
