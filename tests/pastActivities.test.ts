import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pastFromEvent, suggestActivities, type PastActivity } from "../lib/calendar/pastActivities";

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
