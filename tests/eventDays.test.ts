import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getEventOnDay,
  getEventRange,
  getRepeatDays,
  moveEventToRange,
} from "../lib/calendar/eventDays";
import { activityOccursOnDate } from "../lib/calendar/utils";

const day = (date: number, hour = 0, minute = 0) => new Date(2026, 11, date, hour, minute);
const event = (start: Date, end: Date) => ({
  start_time: start.toISOString(),
  end_time: end.toISOString(),
});

describe("events over several days", () => {
  const trip = event(day(23, 9), day(25, 15, 30));

  test("each day gets its own part", () => {
    assert.deepEqual(getEventRange(trip), { from: "2026-12-23", to: "2026-12-25" });
    assert.equal(getEventOnDay(trip, day(22)), null);
    assert.deepEqual(getEventOnDay(trip, day(23)), { start: "09:00", end: "23:59" });
    assert.deepEqual(getEventOnDay(trip, day(24)), { start: "00:00", end: "23:59" });
    assert.deepEqual(getEventOnDay(trip, day(25)), { start: "00:00", end: "15:30" });
    assert.equal(getEventOnDay(trip, day(26)), null);
  });

  test("one day stays as it was, and midnight does not reach the next day", () => {
    assert.deepEqual(getEventOnDay(event(day(23, 9), day(23, 10)), day(23)), { start: "09:00", end: "10:00" });
    const allDay = event(day(23), day(24));
    assert.deepEqual(getEventOnDay(allDay, day(23)), { start: "00:00", end: "23:59" });
    assert.equal(getEventOnDay(allDay, day(24)), null);
    const instant = event(day(23), day(23));
    assert.deepEqual(getEventOnDay(instant, day(23)), { start: "00:00", end: "00:00" });
  });

  test("moving keeps the times", () => {
    const moved = moveEventToRange(trip, { from: "2026-12-28", to: "2026-12-28" });
    assert.equal(moved.start_time, day(28, 9).toISOString());
    assert.equal(moved.end_time, day(28, 15, 30).toISOString());
    const allDay = moveEventToRange(event(day(23), day(24)), { from: "2026-12-28", to: "2026-12-29" });
    assert.deepEqual(getEventRange(allDay), { from: "2026-12-28", to: "2026-12-29" });
  });
});

describe("repeating several days", () => {
  test("up to a week, and one date a month", () => {
    const weekend = { from: "2026-12-25", to: "2026-12-28" };
    assert.deepEqual(getRepeatDays(weekend, "weekly"), [4, 5, 6, 0]);
    assert.equal(getRepeatDays({ from: "2026-12-01", to: "2026-12-08" }, "weekly"), null);
    assert.equal(getRepeatDays(weekend, "monthly"), null);
    assert.deepEqual(getRepeatDays({ from: "2026-12-25", to: "2026-12-25" }, "monthly"), [4]);
  });

  test("every other week keeps the days together across a weekend", () => {
    const series = {
      days_of_week: getRepeatDays({ from: "2026-12-25", to: "2026-12-28" }, "biweekly")!,
      recurrence: "biweekly",
      recurrence_start: "2026-12-25",
    };
    const hits = Array.from({ length: 21 }, (_, index) => 25 + index).filter((date) =>
      activityOccursOnDate(series, day(date)),
    );
    assert.deepEqual(hits, [25, 26, 27, 28, 39, 40, 41, 42]);
  });
});
