import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  countRangeDays,
  isInRange,
  setRangeFrom,
  setRangeTo,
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

  test("the last day follows a later first day, and never comes before it", () => {
    assert.deepEqual(setRangeFrom(range, "2027-01-10"), { from: "2027-01-10", to: "2027-01-10" });
    assert.deepEqual(setRangeFrom(range, "2026-12-30"), { from: "2026-12-30", to: "2027-01-03" });
    assert.deepEqual(setRangeTo(range, "2026-12-01"), { from: "2026-12-28", to: "2026-12-28" });
  });

  test("finds what is already waiting inside the range", () => {
    assert.equal(isInRange(range, "2026-12-28"), true);
    assert.equal(isInRange(range, "2027-01-03T00:00:00"), true);
    assert.equal(isInRange(range, "2027-01-04"), false);
  });
});
