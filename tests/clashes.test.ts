import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findClashes } from "../lib/calendar/clashes";

// Monday 21 December 2026, local time.
const now = new Date(2026, 11, 21, 8, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);

const springa = {
  id: "springa",
  activity_name: "Springa",
  days_of_week: [0], // Mondays
  recurrence: "weekly",
  recurrence_start: "2026-12-01",
  start_time: "15:00:00",
  end_time: "15:30:00",
};

describe("findClashes", () => {
  test("a one-off event overlapping a weekly activity clashes", () => {
    const clashes = findClashes(
      { kind: "event", start: at(21, 15), end: at(21, 16) },
      { events: [], series: [springa] },
      now,
    );
    assert.deepEqual(clashes.map((clash) => [clash.name, clash.start.getHours()]), [["Springa", 15]]);
  });

  test("back-to-back times and other days do not clash", () => {
    const sources = { events: [], series: [springa] };
    assert.equal(findClashes({ kind: "event", start: at(21, 15, 30), end: at(21, 16) }, sources, now).length, 0);
    assert.equal(findClashes({ kind: "event", start: at(22, 15), end: at(22, 16) }, sources, now).length, 0);
  });

  test("a cancelled or moved occurrence is respected", () => {
    const candidate = { kind: "event" as const, start: at(21, 15), end: at(21, 16) };
    const base = { activity_id: "springa", occurrence_date: "2026-12-21", activity_name: null };
    assert.equal(findClashes(candidate, { events: [], series: [springa], exceptions: [
      { ...base, is_cancelled: true, start_time: null, end_time: null },
    ] }, now).length, 0);
    assert.equal(findClashes(candidate, { events: [], series: [springa], exceptions: [
      { ...base, is_cancelled: false, start_time: "17:00:00", end_time: "18:00:00" },
    ] }, now).length, 0);
  });

  test("a new weekly series finds a one-off event weeks ahead and skips all-day ones", () => {
    const clashes = findClashes(
      {
        kind: "series",
        schedule: { days_of_week: [0], recurrence: "weekly", recurrence_start: null },
        startTime: "15:00",
        endTime: "16:00",
      },
      {
        events: [
          { id: "fotboll", activity_name: "Fotboll", start_time: at(4 + 31, 15, 30).toISOString(), end_time: at(4 + 31, 16, 30).toISOString() },
          { id: "jul", activity_name: "Jul", start_time: at(28, 0).toISOString(), end_time: at(28, 23, 59).toISOString() },
        ],
        series: [],
      },
      now,
    );
    assert.deepEqual(clashes.map((clash) => clash.name), ["Fotboll"]);
  });
});
