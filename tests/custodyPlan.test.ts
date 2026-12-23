import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getWeekOwners,
  isEmptyCustodyPlan,
  planToDrafts,
  readSimplePlan,
  type SimpleCustodyPlan,
  hasOverlap,
} from "../lib/calendar/custodyPlan";

const IDS = ["me", "erik", "lisa"];
const alternating: SimpleCustodyPlan = { kind: "alternating", odd: "me", even: "erik" };
const weekdays: SimpleCustodyPlan = {
  kind: "weekdays",
  owners: ["me", "me", "me", "erik", "erik", "erik", "erik"],
};

describe("custody plan", () => {
  test("a simple plan survives being saved and read again", () => {
    assert.deepEqual(readSimplePlan(planToDrafts(alternating, IDS)), alternating);
    assert.deepEqual(readSimplePlan(planToDrafts(weekdays, IDS)), weekdays);
  });

  test("guardians outside the plan get no days", () => {
    assert.deepEqual(planToDrafts(alternating, IDS).lisa.days, []);
  });

  test("no days at all is empty, and no plan", () => {
    const drafts = planToDrafts({ kind: "weekdays", owners: Array(7).fill(null) }, IDS);
    assert.equal(isEmptyCustodyPlan(drafts), true);
    assert.equal(readSimplePlan(drafts), null);
  });

  test("own times are never taken for a simple plan", () => {
    const drafts = planToDrafts(weekdays, IDS);
    drafts.me.dayTimeRanges[0] = { start: "00:00", end: "08:00" };
    assert.equal(readSimplePlan(drafts), null);
  });

  test("two guardians on the same day is not a simple plan", () => {
    const drafts = planToDrafts(weekdays, IDS);
    drafts.erik.days = [0, 3, 4, 5, 6];
    assert.equal(readSimplePlan(drafts), null);
  });

  test("part of every other week is not a simple plan", () => {
    const drafts = planToDrafts(alternating, IDS);
    drafts.erik.days = [0, 1, 2];
    assert.equal(readSimplePlan(drafts), null);
  });

  test("the week's owners follow its number", () => {
    const drafts = planToDrafts(alternating, IDS);
    assert.deepEqual(getWeekOwners(drafts, new Date(2026, 11, 23)), Array(7).fill(["erik"])); // week 52
    assert.deepEqual(getWeekOwners(drafts, new Date(2026, 11, 30)), Array(7).fill(["me"])); // week 53
    assert.deepEqual(getWeekOwners(drafts, new Date(2027, 0, 6)), Array(7).fill(["me"])); // week 1
  });

  test("a shared day lists whoever starts first, first", () => {
    const drafts = planToDrafts(weekdays, IDS);
    drafts.me.dayTimeRanges[0] = { start: "08:00", end: "23:59" };
    drafts.lisa.days = [0];
    drafts.lisa.dayTimeRanges[0] = { start: "00:00", end: "08:00" };
    assert.deepEqual(getWeekOwners(drafts, new Date(2026, 11, 23))[0], ["lisa", "me"]);
  });
});

describe("two people at once", () => {
  const drafts = (dadStart: string) => ({
    mum: { days: [0], dayTimeRanges: { 0: { start: "00:00", end: "08:00" } }, weekPattern: "all" as const },
    dad: { days: [0], dayTimeRanges: { 0: { start: dadStart, end: "23:59" } }, weekPattern: "odd" as const },
  });
  const oddWeek = new Date(2026, 11, 28);

  test("a clean handover is not an overlap", () => {
    assert.equal(hasOverlap(drafts("08:00"), oddWeek), false);
  });

  test("an overlap is found, only in the weeks it happens", () => {
    assert.equal(hasOverlap(drafts("07:00"), oddWeek), true);
    assert.equal(hasOverlap(drafts("07:00"), new Date(2026, 11, 21)), false);
  });
});
