import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  activityOccursOnDate, nextOccurrence, suggestedEnd,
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

describe("activity schedules", () => {
  const local = (key: string) => parseLocalDateInput(key)!;
  test("legacy weekly rows keep their weekdays", () => {
    assert.equal(activityOccursOnDate({ days_of_week: [0] }, local("2026-12-28")), true);
    assert.equal(activityOccursOnDate({ days_of_week: [0] }, local("2026-12-29")), false);
  });

  test("biweekly cycles cross ISO week 53 and daylight saving without drifting", () => {
    const schedule = { recurrence: "biweekly", recurrence_start: "2026-12-28", days_of_week: [0, 2] };
    for (const date of ["2026-12-28", "2026-12-30", "2027-01-11", "2027-04-05"]) {
      assert.ok(activityOccursOnDate(schedule, local(date)), date);
    }
    for (const date of ["2026-12-14", "2026-12-29", "2027-01-04", "2027-03-29"]) {
      assert.ok(!activityOccursOnDate(schedule, local(date)), date);
    }
  });

  test("monthly dates clamp in February and return to the original day", () => {
    const schedule = { recurrence: "monthly", recurrence_start: "2028-01-31", days_of_week: [0] };
    for (const date of ["2028-01-31", "2028-02-29", "2028-03-31", "2029-02-28"]) {
      assert.ok(activityOccursOnDate(schedule, local(date)), date);
    }
    assert.ok(!activityOccursOnDate(schedule, local("2028-03-29")));
    const next = nextOccurrence(schedule, date => date.getMonth() === 0 ? null : "10:30", local("2026-01-01"));
    assert.deepEqual(next, new Date(2028, 1, 29, 10, 30));
  });

  test("default duration follows the start and preserves valid custom ends", () => {
    assert.equal(suggestedEnd("09:30", "09:00", "10:00"), "10:30");
    assert.equal(suggestedEnd("10:00", "09:00", "12:00"), "12:00");
    assert.equal(suggestedEnd("23:15", "09:00", "10:00"), "23:59");
  });
});
