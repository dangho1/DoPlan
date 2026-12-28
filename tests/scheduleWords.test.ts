import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { planToDrafts, rollingToDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek, type RollingPlan } from "../lib/calendar/custodyRolling";
import { getScheduleWords } from "../lib/calendar/scheduleWords";

const IDS = ["mum", "dad"];
const TODAY = new Date(2026, 11, 28); // a Monday
const rolling = (plan: RollingPlan) => rollingToDrafts(plan, IDS, {}, null, "2026-12-28");
const day = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
const weeks = (start: string, today = TODAY) => {
  const words = getScheduleWords(rolling(everyOtherWeek(start, "dad", "mum")), today);
  assert.ok(words?.kind === "weeks");
  return [words.first.id, day(words.first.from), words.second.id, day(words.second.from)];
};

describe("a schedule in words", () => {
  test("every other week starts with whoever has the first week", () => {
    assert.deepEqual(weeks("2026-12-28"), ["dad", "2026-12-28", "mum", "2027-1-4"]);
    assert.deepEqual(weeks("2027-02-05"), ["dad", "2027-2-5", "mum", "2027-2-12"]);
  });

  test("one that has begun says whose week it is now", () => {
    assert.deepEqual(weeks("2026-12-28", new Date(2027, 0, 10)), [
      "mum", "2027-1-4", "dad", "2027-1-11",
    ]);
    // Over the change to summer time.
    assert.deepEqual(weeks("2027-03-22", new Date(2027, 2, 29)), [
      "mum", "2027-3-29", "dad", "2027-4-5",
    ]);
  });

  test("turns of other lengths", () => {
    const turns = [
      { guardianId: "dad", days: 2 },
      { guardianId: "mum", days: 3 },
    ];
    const words = getScheduleWords(rolling({ kind: "days", start: "2026-12-28", turns }), TODAY);
    assert.ok(words?.kind === "turns");
    assert.deepEqual(words.turns, turns);
    assert.equal(day(words.from), "2026-12-28");
  });

  test("weekdays in a row are kept together", () => {
    const owners = ["mum", "mum", "dad", "dad", "dad", null, "mum"];
    assert.deepEqual(getScheduleWords(planToDrafts({ kind: "weekdays", owners }, IDS), TODAY), {
      kind: "weekdays",
      people: [
        { id: "mum", runs: [{ from: 0, to: 1 }, { from: 6, to: 6 }] },
        { id: "dad", runs: [{ from: 2, to: 4 }] },
      ],
    });
  });

  test("the rest", () => {
    const all = (id: string) => Array.from({ length: 7 }, () => id);
    assert.equal(getScheduleWords({}, TODAY), null);
    assert.deepEqual(
      getScheduleWords(planToDrafts({ kind: "weekdays", owners: all("mum") }, IDS), TODAY),
      { kind: "always", id: "mum" },
    );
    assert.deepEqual(
      getScheduleWords(planToDrafts({ kind: "alternating", odd: "mum", even: "dad" }, IDS), TODAY),
      { kind: "weekNumbers", odd: "mum", even: "dad" },
    );
    const own = { days: [0], dayTimeRanges: { 0: { start: "08:00", end: "17:00" } }, weekPattern: "all" as const };
    assert.deepEqual(getScheduleWords({ mum: own }, TODAY), { kind: "ownTimes" });
  });
});
