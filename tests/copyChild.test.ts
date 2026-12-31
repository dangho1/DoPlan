import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  activitiesToCopy,
  activityCopy,
  sameDrafts,
  sameGuardians,
  scheduleDrafts,
} from "../lib/copyChild";
import type { RecurringActivity } from "../lib/types";

const activity = (changes: Partial<RecurringActivity> = {}): RecurringActivity => ({
  id: "1",
  child_id: "morgan",
  user_id: "me",
  activity_name: "Football",
  activity_type: null,
  approval_status: "approved",
  color: "#123456",
  created_at: null,
  days_of_week: [1, 3],
  decided_at: "2026-01-01",
  decided_by: "dad",
  end_time: "18:00:00",
  is_active: true,
  location: "Hall",
  notes: null,
  own_user_id: null,
  recurrence: "weekly",
  recurrence_start: null,
  start_time: "17:00:00",
  updated_at: null,
  ...changes,
});

describe("copying from one child to another", () => {
  test("a schedule needs the same guardians, in any order", () => {
    assert.equal(sameGuardians(["me", "dad"], ["dad", "me"]), true);
    assert.equal(sameGuardians(["me", "dad"], ["me"]), false);
    assert.equal(sameGuardians(["me", "dad"], ["me", "aunt"]), false);
    assert.equal(sameGuardians([], []), false);
  });

  test("the proposal mentions every guardian and drops those who left", () => {
    const drafts = scheduleDrafts(
      [
        { user_id: "me", days_of_week: [2, 0], day_time_ranges: { 0: { start: "08:00", end: "14:00" } }, week_pattern: "odd" },
        { user_id: "gone", days_of_week: [5], day_time_ranges: {}, week_pattern: "all" },
      ],
      ["me", "dad"],
    );
    assert.deepEqual(drafts, {
      me: {
        days: [0, 2],
        dayTimeRanges: { 0: { start: "08:00", end: "14:00" }, 2: { start: "00:00", end: "23:59" } },
        weekPattern: "odd",
      },
      dad: { days: [], dayTimeRanges: {}, weekPattern: "all" },
    });
  });

  test("knows when both already have the same schedule", () => {
    const row = { user_id: "me", days_of_week: [0, 1], day_time_ranges: {}, week_pattern: "all" };
    const one = scheduleDrafts([row], ["me"]);
    assert.equal(sameDrafts(one, scheduleDrafts([{ ...row, days_of_week: [1, 0] }], ["me"])), true);
    assert.equal(sameDrafts(one, scheduleDrafts([{ ...row, week_pattern: "odd" }], ["me"])), false);
    assert.equal(sameDrafts(one, scheduleDrafts([], ["me"])), false);
  });

  test("skips what is paused, not agreed on or already there", () => {
    const from = [
      activity(),
      activity({ id: "2", activity_name: "Piano" }),
      activity({ id: "3", activity_name: "Chess", is_active: false }),
      activity({ id: "4", activity_name: "Judo", approval_status: "pending" }),
      activity({ id: "5", activity_name: "Dance", approval_status: "declined" }),
    ];
    const existing = [
      activity({ id: "9", activity_name: " football", days_of_week: [3, 1], start_time: "17:00", end_time: "18:00", approval_status: "pending" }),
    ];
    assert.deepEqual(activitiesToCopy(from, existing).map((item) => item.id), ["2"]);
  });

  test("the same activity in the other week is another one", () => {
    const odd = activity({ recurrence: "biweekly", recurrence_start: "2026-01-05" });
    const even = activity({ recurrence: "biweekly", recurrence_start: "2026-01-12" });
    assert.equal(activitiesToCopy([odd], [even]).length, 1);
  });

  test("a copy carries no answer from before", () => {
    const copy = activityCopy(activity());
    for (const key of ["id", "child_id", "user_id", "approval_status", "decided_by", "decided_at"]) {
      assert.equal(key in copy, false, key);
    }
    assert.equal(copy.location, "Hall");
  });
});
