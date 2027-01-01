import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addHandoverToNote, findHandover, isMoreHandover, readHandoverInNote, splitHandovers } from "../lib/calendar/handover";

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

describe("readHandoverInNote", () => {
  const prefixes = ["Hands over:", "Går över:"];
  const labels = {
    schoolStart: ["When school starts", "När skolan börjar"],
    schoolEnd: ["When collected", "När barnet hämtas eller går hem"],
    custom: ["At {time}", "Klockan {time}"],
    afterCare: ["After care", "När barnet hämtas på fritids"],
    activity: ["After an activity", "Efter en aktivitet"],
    broughtHome: ["Brought home", "När barnet lämnas hemma"],
    collectedHome: ["Collected at home", "När den andra hämtar hemma"],
  };
  const read = (note: string) => readHandoverInNote(note, prefixes, labels);

  test("gets back what was put there, in either language", () => {
    const found = read(addHandoverToNote("Pack skates", "Går över:", "När barnet hämtas på fritids. Samma."));
    assert.equal(found?.rule.kind, "afterCare");
    assert.equal(found?.rest, "Pack skates");
    assert.equal(read("Hands over: When school starts.")?.rule.kind, "schoolStart");
    const custom = read("Går över: Klockan 16:30. Samma.");
    assert.deepEqual([custom?.rule.kind, custom?.rule.time, custom?.rest], ["custom", "16:30", ""]);
  });

  test("leaves other notes alone", () => {
    assert.equal(read("Pack skates"), null);
    assert.equal(read("Hands over: somewhere"), null);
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
