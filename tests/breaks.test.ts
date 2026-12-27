import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  BREAK_TYPE,
  breakType,
  isBreak,
  isDayOff,
  namesToPause,
  pausedOccurrences,
  pausesActivities,
} from "../lib/calendar/breaks";
import { findClashes } from "../lib/calendar/clashes";
import { indexOccurrenceExceptions, resolveOccurrence } from "../lib/calendar/exceptions";

const base = { name: "Football", start: "17:00", end: "18:00" };
const football = {
  id: "football",
  child_id: "dodo",
  activity_name: "Football",
  days_of_week: [1], // Tuesdays
  recurrence: "weekly",
  recurrence_start: "2027-01-01",
  start_time: "17:00:00",
  end_time: "18:00:00",
};
// Monday to Sunday.
const winter = {
  child_id: "dodo",
  start_time: new Date(2027, 1, 22, 0, 0).toISOString(),
  end_time: new Date(2027, 1, 28, 23, 59).toISOString(),
};

describe("days off", () => {
  test("only an event of that kind is one", () => {
    assert.equal(isBreak({ event_type: BREAK_TYPE }), true);
    assert.equal(isBreak({ event_type: breakType(true) }), true);
    assert.equal(isBreak({ event_type: "scheduled" }), false);
    assert.equal(isBreak({ event_type: null }), false);
    assert.equal(isBreak({}), false);
  });

  test("activities go on unless asked to pause", () => {
    assert.equal(pausesActivities({ event_type: breakType(true) }), true);
    assert.equal(pausesActivities({ event_type: breakType(false) }), false);
  });

  test("a declined one does not mark the day", () => {
    assert.equal(isDayOff([{}, { isBreak: true }]), true);
    assert.equal(isDayOff([{ isBreak: true, isDeclined: true }]), false);
    assert.equal(isDayOff([{}]), false);
    assert.equal(isDayOff([]), false);
  });
});

describe("pausing activities", () => {
  const rows = pausedOccurrences([football, { id: "piano", child_id: "morgan" }], [winter]);
  const on = (id: string, day: string) =>
    resolveOccurrence(id, day, base, indexOccurrenceExceptions(rows));

  test("from the first day to the last, and not outside", () => {
    assert.equal(on("football", "2027-02-22"), null);
    assert.equal(on("football", "2027-02-28"), null);
    assert.deepEqual(on("football", "2027-02-21"), base);
    assert.deepEqual(on("football", "2027-03-01"), base);
  });

  test("another child's go on", () => {
    assert.deepEqual(on("piano", "2027-02-23"), base);
  });

  test("a paused one does not clash, even when changed for that day", () => {
    const start = new Date(2027, 1, 23, 17, 0);
    const candidate = { kind: "event" as const, start, end: new Date(2027, 1, 23, 18, 0) };
    const changed = { ...rows[0], occurrence_date: "2027-02-23", is_cancelled: false };
    const clashes = (exceptions: typeof rows) =>
      findClashes(candidate, { events: [], series: [football], exceptions }).length;
    assert.equal(clashes([changed]), 1);
    assert.equal(clashes([changed, ...rows]), 0);
  });

  test("names only what falls on the days, for the chosen children, once", () => {
    const all = [football, { ...football, id: "2" }, { ...football, child_id: "morgan", activity_name: "Piano" }];
    const week = { from: "2027-02-22", to: "2027-02-28" };
    assert.deepEqual(namesToPause(all, ["dodo"], week), ["Football"]);
    assert.deepEqual(namesToPause(all, ["dodo", "morgan"], week), ["Football", "Piano"]);
    assert.deepEqual(namesToPause(all, ["dodo"], { from: "2027-02-24", to: "2027-02-28" }), []);
  });
});

test("a holiday nobody can say yes to any more is not a day off", () => {
  assert.equal(isDayOff([{ isBreak: true, isLapsed: true }]), false);
  assert.equal(isDayOff([{ isBreak: true }]), true);
});
