import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addTurn,
  changeTurnGuardian,
  everyOtherWeek,
  getCycleLength,
  getRollingOwner,
  getRollingWeek,
  pickTurnGuardian,
  removeTurn,
  setTurnDays,
  type RollingPlan,
} from "../lib/calendar/custodyRolling";

const plan: RollingPlan = {
  kind: "days",
  start: "2026-12-28", // a Monday
  turns: [
    { guardianId: "dad", days: 2 },
    { guardianId: "mum", days: 3 },
  ],
};
const week = (p: RollingPlan, monday: Date) =>
  getRollingWeek(p, monday)
    .map(([id]) => (id ? id[0] : "-"))
    .join("");

describe("rolling custody", () => {
  test("two days and three days move through the weekdays", () => {
    assert.equal(week(plan, new Date(2026, 11, 28)), "ddmmmdd");
    assert.equal(week(plan, new Date(2027, 0, 4)), "mmmddmm");
  });

  test("nobody is scheduled before the start date", () => {
    assert.equal(getRollingOwner(plan, new Date(2026, 11, 27)), null);
    assert.equal(week({ ...plan, start: "2026-12-30" }, new Date(2026, 11, 28)), "--ddmmm");
  });

  test("daylight saving does not shift the cycle", () => {
    for (let day = 0; day < 400; day++) {
      const expected = day % 5 < 2 ? "dad" : "mum";
      assert.equal(getRollingOwner(plan, new Date(2026, 11, 28 + day)), expected);
    }
  });

  test("2-2-3 swaps weekends over two weeks", () => {
    const days = [2, 2, 3, 2, 2, 3];
    const turns = days.map((d, i) => ({ guardianId: i % 2 ? "mum" : "dad", days: d }));
    const p = { ...plan, turns };
    assert.equal(getCycleLength(p), 14);
    assert.equal(week(p, new Date(2026, 11, 28)), "ddmmddd");
    assert.equal(week(p, new Date(2027, 0, 4)), "mmddmmm");
    assert.equal(week(p, new Date(2027, 0, 11)), "ddmmddd");
  });

  test("every other week keeps alternating from week 53 to week 1", () => {
    const p = everyOtherWeek("2026-12-21", "mum", "dad");
    assert.equal(week(p, new Date(2026, 11, 21)), "mmmmmmm"); // week 52
    assert.equal(week(p, new Date(2026, 11, 28)), "ddddddd"); // week 53
    assert.equal(week(p, new Date(2027, 0, 4)), "mmmmmmm"); // week 1
    assert.equal(week(p, new Date(2027, 0, 11)), "ddddddd"); // week 2
  });

  test("every other week can change hands on a Friday", () => {
    const p = everyOtherWeek("2027-01-01", "mum", "dad");
    assert.equal(week(p, new Date(2027, 0, 4)), "mmmmddd");
  });

  test("picking whoever already has the turn changes nothing", () => {
    assert.deepEqual(pickTurnGuardian(plan, 0, "dad"), plan);
  });

  test("days stay between 1 and 14", () => {
    assert.equal(setTurnDays(plan, 0, 0).turns[0].days, 1);
    assert.equal(setTurnDays(plan, 0, 99).turns[0].days, 14);
  });

  test("changing one of two turns swaps the guardians but keeps the days", () => {
    assert.deepEqual(changeTurnGuardian(plan, 0, ["dad", "mum"]).turns, [
      { guardianId: "mum", days: 2 },
      { guardianId: "dad", days: 3 },
    ]);
  });

  test("a third guardian takes the turn without moving the other", () => {
    assert.deepEqual(
      changeTurnGuardian(plan, 1, ["dad", "mum", "gran"]).turns.map((turn) => turn.guardianId),
      ["dad", "gran"],
    );
  });

  test("added turns keep alternating and can be removed", () => {
    const longer = addTurn(plan);
    assert.deepEqual(longer.turns.map((turn) => turn.guardianId), ["dad", "mum", "dad"]);
    assert.deepEqual(removeTurn(longer, 2), plan);
  });
});
