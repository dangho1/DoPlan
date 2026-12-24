import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  countRangeDays,
  dayAtPoint,
  getRangeDates,
  isInRange,
  rangeBetween,
} from "../lib/calendar/overrideRange";

const range = { from: "2026-12-28", to: "2027-01-03" };

describe("temporary change over several days", () => {
  test("both ends count, also across New Year", () => {
    assert.equal(countRangeDays(range), 7);
    assert.equal(countRangeDays({ from: "2026-12-28", to: "2026-12-28" }), 1);
  });

  test("daylight saving does not add or drop a day", () => {
    assert.equal(countRangeDays({ from: "2027-03-27", to: "2027-03-29" }), 3);
    assert.equal(countRangeDays({ from: "2026-10-24", to: "2026-10-26" }), 3);
  });

  test("a missing date or a swapped range covers nothing", () => {
    assert.equal(countRangeDays({ from: "", to: "2027-01-03" }), 0);
    assert.equal(countRangeDays({ from: "2027-01-03", to: "2026-12-28" }), 0);
  });

  test("lists every day of the range", () => {
    const dates = getRangeDates(range);
    assert.equal(dates.length, 7);
    assert.deepEqual([dates[0].getDate(), dates[6].getDate()], [28, 3]);
    assert.deepEqual(getRangeDates({ from: "", to: "" }), []);
  });

  test("two days make a range in either order", () => {
    assert.deepEqual(rangeBetween("2026-12-28", "2027-01-03"), range);
    assert.deepEqual(rangeBetween("2027-01-03", "2026-12-28"), range);
  });

  test("finds the day under the finger, also outside the month", () => {
    // December 2026 starts on a Tuesday.
    const grid = { width: 700, rowHeight: 48, leading: 1, dayCount: 31 };
    assert.equal(dayAtPoint({ x: 150, y: 10 }, grid), 1);
    assert.equal(dayAtPoint({ x: 650, y: 60 }, grid), 13);
    assert.equal(dayAtPoint({ x: 10, y: 10 }, grid), 1);
    assert.equal(dayAtPoint({ x: 690, y: 230 }, grid), 31);
    assert.equal(dayAtPoint({ x: -20, y: -20 }, grid), 1);
    assert.equal(dayAtPoint({ x: 900, y: 900 }, grid), 31);
  });

  test("finds what is already waiting inside the range", () => {
    assert.equal(isInRange(range, "2026-12-28"), true);
    assert.equal(isInRange(range, "2027-01-03T00:00:00"), true);
    assert.equal(isInRange(range, "2027-01-04"), false);
  });
});
