import assert from "node:assert/strict";
import { test } from "node:test";
import { getInterval, getNextDue } from "../lib/recurringExpenses";

const template = (start_date: string, interval_unit?: string, interval_count?: number) => ({
  start_date,
  day_of_month: Math.min(Number(start_date.slice(8)), 28),
  interval_unit,
  interval_count,
});

test("counts from the first time", () => {
  assert.equal(getNextDue(template("2026-12-24", "week", 1), "2026-12-24"), "2026-12-31");
  assert.equal(getNextDue(template("2026-12-24", "week", 2), "2026-12-31"), "2027-01-07");
  assert.equal(getNextDue(template("2026-12-24", "day", 10), "2026-12-24"), "2027-01-03");
  assert.equal(getNextDue(template("2026-11-15", "month", 3), "2026-12-24"), "2027-02-15");
  assert.equal(getNextDue(template("2028-02-29", "year", 1), "2028-03-01"), "2029-02-28");
  assert.equal(getNextDue(template("2027-02-01", "week", 1), "2026-12-24"), "2027-02-01");
});

test("the 31st is still the 31st after February", () => {
  assert.equal(getNextDue(template("2027-01-31", "month", 1), "2027-02-01"), "2027-02-28");
  assert.equal(getNextDue(template("2027-01-31", "month", 1), "2027-03-01"), "2027-03-31");
});

test("one saved by an older version is once a month, on its day", () => {
  const old = { start_date: "2026-11-20", day_of_month: 5 };
  assert.deepEqual(getInterval(old), { unit: "month", count: 1 });
  assert.equal(getNextDue(old, "2026-12-24"), "2027-01-05");
});
