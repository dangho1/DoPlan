import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pastFromEvent, suggestActivities, wasWeekBefore, type PastActivity } from "../lib/calendar/pastActivities";

const past = (patch: Partial<PastActivity> = {}): PastActivity => ({
  name: "Fotboll",
  childId: "a",
  start: "17:00",
  end: "18:30",
  location: null,
  at: "2026-10-01T15:00:00Z",
  ...patch,
});
const names = (list: PastActivity[]) => list.map(({ name }) => name);

describe("suggestions while writing", () => {
  test("need two letters, at the beginning of a word", () => {
    const list = [past(), past({ name: "Match i fotboll" }), past({ name: "Barfota" })];
    assert.deepEqual(suggestActivities(list, "f", []), []);
    assert.deepEqual(names(suggestActivities(list, " FOT", [])), ["Fotboll", "Match i fotboll"]);
  });

  test("one per name, the latest", () => {
    const list = [past(), past({ name: "fotboll ", start: "16:00", at: "2026-12-01T15:00:00Z" })];
    assert.deepEqual(suggestActivities(list, "fot", []).map(({ start }) => start), ["16:00"]);
  });

  test("a chosen child's own comes first", () => {
    const list = [past({ childId: "b", at: "2026-12-01T15:00:00Z" }), past()];
    assert.equal(suggestActivities(list, "fot", ["a"])[0].childId, "a");
    assert.equal(suggestActivities(list, "fot", [])[0].childId, "b");
  });

  test("at most three", () => {
    const list = ["Fot 1", "Fot 2", "Fot 3", "Fot 4"].map((name) => past({ name }));
    assert.equal(suggestActivities(list, "fot", []).length, 3);
  });

  test("an event over several days brings no times", () => {
    const event = { activity_name: " Läger ", child_id: null, location: " " };
    const start = new Date(2026, 5, 1, 9).toISOString();
    assert.deepEqual(
      pastFromEvent({ ...event, start_time: start, end_time: new Date(2026, 5, 3, 15).toISOString() }),
      { name: "Läger", childId: null, start: null, end: null, location: null, at: start },
    );
    assert.equal(
      pastFromEvent({ ...event, start_time: start, end_time: new Date(2026, 5, 1, 10).toISOString() }).end,
      "10:00",
    );
  });
});

describe("the same as the week before", () => {
  const on = (day: number, patch: Partial<PastActivity> = {}) =>
    past({ at: new Date(2026, 11, day, 17).toISOString(), ...patch });
  // Tuesday the 15th, a week after the 8th.
  const next = { name: " fotboll", childIds: ["a"], date: new Date(2026, 11, 15), start: "17:00" };

  test("is a series", () => {
    assert.equal(wasWeekBefore([on(8)], next), true);
  });
  test("needs the same day, time, name and child", () => {
    for (const item of [on(9), on(1), on(8, { start: "18:00" }), on(8, { name: "Simning" }), on(8, { childId: "b" })]) {
      assert.equal(wasWeekBefore([item], next), false);
    }
    assert.equal(wasWeekBefore([on(8)], { ...next, childIds: ["a", "b"] }), false);
    assert.equal(wasWeekBefore([on(8)], { ...next, childIds: [] }), false);
  });
  test("is not asked about when it repeats already or is entered ahead", () => {
    assert.equal(wasWeekBefore([on(8), on(1, { isSeries: true })], next), false);
    assert.equal(wasWeekBefore([on(8), on(22)], next), false);
  });
});

test("your own, two weeks in a row, is a series too", () => {
  const before = { name: "Gym", childId: null, start: "18:00", end: "19:00", location: null, at: new Date(2026, 11, 22, 18).toISOString() };
  const next = { name: "gym", date: new Date(2026, 11, 29), start: "18:00" };
  assert.ok(wasWeekBefore([before], { ...next, childIds: [null] }));
  assert.ok(!wasWeekBefore([before], { ...next, childIds: ["dodo"] }));
});
