import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getDayOfWeekMondayIndex,
  getDaysInMonth,
  getWeekPatternForDate,
  isMinuteInRange,
  parseLocalDateInput,
  parseMinutes,
} from "../lib/calendar/utils";

describe("weekday mapping", () => {
  test("uses Monday = 0 to match the rest of the app", () => {
    assert.equal(getDayOfWeekMondayIndex(new Date(2026, 4, 18)), 0); // Monday
    assert.equal(getDayOfWeekMondayIndex(new Date(2026, 4, 24)), 6); // Sunday
  });
});

describe("getDaysInMonth", () => {
  test("always fills exactly six weeks", () => {
    for (let month = 0; month < 12; month++) {
      const days = getDaysInMonth(new Date(2026, month, 1));
      assert.equal(days.length, 42);
    }
  });

  test("starts on Monday and marks the month", () => {
    const days = getDaysInMonth(new Date(2026, 4, 1)); // May 2026 starts on Friday
    assert.equal(days[0].date.getDay(), 1);
    assert.equal(days[0].isCurrentMonth, false);
    assert.equal(days.filter((day) => day.isCurrentMonth).length, 31);
  });
});

describe("parseLocalDateInput", () => {
  test("parses a real date", () => {
    const parsed = parseLocalDateInput("2026-05-18");
    assert.ok(parsed);
    assert.equal(parsed.getFullYear(), 2026);
    assert.equal(parsed.getMonth(), 4);
    assert.equal(parsed.getDate(), 18);
  });

  test("rejects impossible dates", () => {
    assert.equal(parseLocalDateInput("2026-02-29"), null);
    assert.equal(parseLocalDateInput("18/05/2026"), null);
  });
});

describe("time ranges", () => {
  test("parses minutes of the day", () => {
    assert.equal(parseMinutes("00:00"), 0);
    assert.equal(parseMinutes("23:59"), 1439);
    assert.equal(parseMinutes("24:00"), null);
    assert.equal(parseMinutes("nope"), null);
  });

  test("handles daytime ranges", () => {
    assert.equal(isMinuteInRange(9 * 60, "08:00", "17:00"), true);
    assert.equal(isMinuteInRange(7 * 60, "08:00", "17:00"), false);
    assert.equal(isMinuteInRange(17 * 60, "08:00", "17:00"), false);
  });

  test("handles ranges that wrap midnight", () => {
    assert.equal(isMinuteInRange(23 * 60, "22:00", "06:00"), true);
    assert.equal(isMinuteInRange(2 * 60, "22:00", "06:00"), true);
    assert.equal(isMinuteInRange(12 * 60, "22:00", "06:00"), false);
  });
});

describe("getWeekPatternForDate", () => {
  test("alternates by ISO week number", () => {
    // ISO week 1 of 2026 starts on 29 Dec 2025.
    assert.equal(getWeekPatternForDate(new Date(2025, 11, 29)), "odd");
    assert.equal(getWeekPatternForDate(new Date(2026, 0, 5)), "even");
  });
});
