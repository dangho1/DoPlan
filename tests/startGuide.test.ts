import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addName, doubledWeek, isAnswered, livingDraft, restOfTheTime } from "../lib/startGuide";

const EVEN_WEEK = new Date(2026, 11, 24); // Week 52
const ODD_WEEK = new Date(2026, 11, 16); // Week 51
const ALL = [0, 1, 2, 3, 4, 5, 6];

describe("the start guide", () => {
  test("every other week counts from who has this one", () => {
    const pattern = (mineThisWeek: boolean, today: Date) =>
      livingDraft({ kind: "alternating", mineThisWeek }, today)?.weekPattern;
    assert.equal(pattern(true, EVEN_WEEK), "even");
    assert.equal(pattern(false, EVEN_WEEK), "odd");
    assert.equal(pattern(true, ODD_WEEK), "odd");
    assert.equal(pattern(false, ODD_WEEK), "even");
    assert.deepEqual(livingDraft({ kind: "alternating", mineThisWeek: true }, ODD_WEEK)?.days, ALL);
  });

  test("certain days, always and later", () => {
    const some = livingDraft({ kind: "weekdays", days: [4, 0] }, ODD_WEEK);
    assert.deepEqual(some?.days, [0, 4]);
    assert.deepEqual(some?.dayTimeRanges[4], { start: "00:00", end: "23:59" });
    assert.deepEqual(livingDraft({ kind: "always" }, ODD_WEEK)?.days, ALL);
    assert.equal(livingDraft({ kind: "later" }, ODD_WEEK), null);
  });

  test("certain days need at least one", () => {
    assert.equal(isAnswered(null), false);
    assert.equal(isAnswered({ kind: "weekdays", days: [] }), false);
    assert.equal(isAnswered({ kind: "weekdays", days: [1] }), true);
    assert.equal(isAnswered({ kind: "later" }), true);
  });

  test("the other parent gets the rest of the time", () => {
    const weeks = livingDraft({ kind: "alternating", mineThisWeek: true }, ODD_WEEK)!;
    assert.equal(restOfTheTime(weeks)?.weekPattern, "even");
    assert.deepEqual(restOfTheTime(weeks)?.days, ALL);
    const days = livingDraft({ kind: "weekdays", days: [0, 1] }, ODD_WEEK)!;
    assert.deepEqual(restOfTheTime(days)?.days, [2, 3, 4, 5, 6]);
  });

  test("nothing is guessed when it is not plain", () => {
    const always = livingDraft({ kind: "always" }, ODD_WEEK)!;
    assert.equal(restOfTheTime(always), null);
    const days = livingDraft({ kind: "weekdays", days: [0, 1] }, ODD_WEEK)!;
    assert.equal(restOfTheTime({ ...days, weekPattern: "odd" }), null);
    assert.equal(
      restOfTheTime({ ...days, dayTimeRanges: { ...days.dayTimeRanges, 0: { start: "08:00", end: "14:00" } } }),
      null,
    );
  });

  test("finds the New Year where the weeks do not swap", () => {
    assert.deepEqual(doubledWeek(EVEN_WEEK, 4), new Date(2027, 0, 4));
    assert.equal(doubledWeek(new Date(2026, 5, 1), 4), null);
  });

  test("names are tidied and kept apart", () => {
    assert.deepEqual(addName(["Alva"], "  Bo  Erik "), ["Alva", "Bo Erik"]);
    assert.deepEqual(addName(["Alva"], "  "), ["Alva"]);
    assert.equal(addName(["Alva"], "alva"), "duplicate");
  });
});
