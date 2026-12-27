import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatLocalDateKey } from "../lib/calendar/utils";
import { dayInStrip, dayInWeek, monthOfWeek, WEEK_COUNT, weekOf, weeksToShow } from "../lib/calendar/weekStrip";

const key = formatLocalDateKey;

describe("the calendar as one list of weeks", () => {
  test("every day is found in its own week, also across summer time and New Year", () => {
    for (let offset = 0; offset < 800; offset++) {
      const day = new Date(2026, 0, 1 + offset);
      const week = weekOf(day);
      assert.equal(key(dayInWeek(week, (day.getDay() + 6) % 7)), key(day));
    }
  });

  test("weeks begin on a Monday and stay inside the list", () => {
    assert.equal(key(dayInWeek(weekOf(new Date(2026, 11, 24)), 0)), "2026-12-21");
    assert.equal(weekOf(new Date(1990, 0, 1)), 0);
    assert.equal(weekOf(new Date(2150, 0, 1)), WEEK_COUNT - 1);
  });

  test("a week belongs to the month most of it is in", () => {
    assert.equal(key(monthOfWeek(weekOf(new Date(2026, 11, 28)))), "2026-12-01");
    assert.equal(key(monthOfWeek(weekOf(new Date(2026, 10, 30)))), "2026-12-01");
  });

  test("finds the day under a finger in a scrolled list", () => {
    const strip = { width: 700, rowHeight: 48, rows: 6, offset: weekOf(new Date(2026, 11, 21)) * 48 };
    assert.equal(key(dayInStrip({ x: 350, y: 10 }, strip)), "2026-12-24");
    assert.equal(key(dayInStrip({ x: 650, y: 60 }, strip)), "2027-01-03");
    assert.equal(key(dayInStrip({ x: -20, y: -50 }, strip)), "2026-12-21");
    assert.equal(key(dayInStrip({ x: 900, y: 900 }, strip)), "2027-01-31");
    assert.equal(key(dayInStrip({ x: 0, y: 30 }, { ...strip, offset: strip.offset + 24 })), "2026-12-28");
  });
});

test("a month gets five weeks, and six only when it needs them", () => {
  assert.equal(weeksToShow(new Date(2027, 1, 1)), 5); // four whole weeks
  assert.equal(weeksToShow(new Date(2027, 0, 1)), 5);
  assert.equal(weeksToShow(new Date(2027, 7, 1)), 6); // starts on a Sunday
});
