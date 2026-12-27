import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { draftRows } from "../lib/calendar/custodyMonth";
import { rollingToDrafts, type CustodyDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek } from "../lib/calendar/custodyRolling";
import { getWaitingDay, getWaitingSchedules } from "../lib/calendar/waitingSchedule";
import { withJoinedParents } from "../lib/calendar/joinedParents";
import { OTHER_PREFIX } from "../lib/calendar/custodyDay";

const START = "2026-12-28"; // a Monday
const TODAY = new Date(2026, 11, 28);
const day = (date: number) => new Date(2026, 11, date);
const week = (mine: number[], theirs: number[]): CustodyDrafts => ({
  me: { days: mine, dayTimeRanges: {}, weekPattern: "all" },
  dad: { days: theirs, dayTimeRanges: {}, weekPattern: "all" },
});
const ask = (drafts: CustodyDrafts, created_at = "1") => ({
  child_id: "kid",
  requested_by: "me",
  created_at,
  proposed_schedules: drafts,
});
const waitingOn = (
  date: Date,
  proposals: ReturnType<typeof ask>[],
  saved: ReturnType<typeof draftRows>,
  overrides: Parameters<typeof getWaitingDay>[4] = [],
) =>
  getWaitingDay("kid", date, getWaitingSchedules(proposals, saved).get("kid"), saved, overrides, TODAY);

describe("days that wait for a schedule to be answered", () => {
  const agreed = draftRows(week([0, 1, 2, 3], [4, 5, 6]), "kid");

  test("only the days that would change, when there is a schedule already", () => {
    const proposal = [ask(week([0, 1, 2], [3, 4, 5, 6]))];
    assert.equal(waitingOn(day(28), proposal, agreed), null);
    assert.deepEqual(waitingOn(day(31), proposal, agreed)?.slots[0].owners, ["dad"]);
  });

  test("every day of the first one, also those already filled in", () => {
    const saved = withJoinedParents(
      draftRows(
        rollingToDrafts(everyOtherWeek(START, "me", `${OTHER_PREFIX}Dad`), ["me"], {}, null, START),
        "kid",
      ),
      [
        { child_id: "kid", user_id: "me" },
        { child_id: "kid", user_id: "dad" },
      ],
    );
    const proposal = [
      ask(rollingToDrafts(everyOtherWeek(START, "me", "dad"), ["me", "dad"], {}, null, START)),
    ];
    assert.equal(waitingOn(day(28), proposal, saved)?.isSame, true);
    // "Dad" is whoever joined, so nothing new is said about his days.
    const his = waitingOn(new Date(2027, 0, 4), proposal, saved);
    assert.deepEqual(his?.slots[0].owners, ["dad"]);
    assert.equal(his?.isSame, true);
    const other = [
      ask(rollingToDrafts(everyOtherWeek(START, "dad", "me"), ["me", "dad"], {}, null, START)),
    ];
    assert.equal(waitingOn(day(28), other, saved)?.isSame, false);
    assert.ok(waitingOn(day(28), proposal, []));
  });

  test("not days that have been, nor a day agreed on by itself", () => {
    const proposal = [ask(week([], [0, 1, 2, 3, 4, 5, 6]))];
    assert.equal(waitingOn(day(23), proposal, agreed), null);
    const change = { child_id: "kid", date: "2026-12-29", assigned_user_id: "me" };
    assert.equal(waitingOn(day(29), proposal, agreed, [change as never]), null);
    assert.ok(waitingOn(day(30), proposal, agreed));
  });

  test("the latest proposal counts, and none is nothing", () => {
    const same = week([0, 1, 2, 3], [4, 5, 6]);
    const other = week([], [0, 1, 2, 3, 4, 5, 6]);
    assert.equal(waitingOn(day(28), [ask(same, "2"), ask(other, "1")], agreed), null);
    assert.ok(waitingOn(day(28), [ask(same, "1"), ask(other, "2")], agreed));
    assert.equal(waitingOn(day(28), [], agreed), null);
  });
});
