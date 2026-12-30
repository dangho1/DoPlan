import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { planToDrafts } from "../lib/calendar/custodyPlan";
import { parseDayTimeRanges } from "../lib/calendar/utils";
import { leaveDrafts } from "../lib/householdProposal";
import { previousSchedule, putAside } from "../lib/previousSchedule";

const two = ["me", "andy"];
const child = { id: "dodo", adults: two };
const weeks = planToDrafts({ kind: "alternating", odd: "me", even: "andy" }, two);
const none = planToDrafts({ kind: "weekdays", owners: Array(7).fill(null) }, two);
const request = (proposed_schedules: unknown, child_id = "dodo") => ({ child_id, requested_by: "andy", proposed_schedules });

describe("the days from before living together", () => {
  test("the last ones agreed on come back, past what was said about how they live", () => {
    const approved = [request(none), request(leaveDrafts("andy", two)), request(weeks, "other"), request(weeks)];
    assert.deepEqual(previousSchedule(child, "me", [], approved), weeks);
    assert.equal(previousSchedule(child, "me", [], [request(none)]), null);
    assert.equal(previousSchedule({ ...child, adults: ["me", "sam"] }, "me", [], approved), null);
  });

  test("days put aside are not days, and are kept when it is done twice", () => {
    const row = { days_of_week: [0, 1, 2, 3, 4, 5, 6], day_time_ranges: {}, week_pattern: "odd" };
    const aside = putAside(row);
    assert.deepEqual(aside.days_of_week, []);
    assert.deepEqual(putAside(aside), aside);
    assert.deepEqual(parseDayTimeRanges(aside.day_time_ranges), {});
    assert.deepEqual(putAside({ ...row, days_of_week: [] }).day_time_ranges, {});
    const back = previousSchedule(child, "me", [{ ...aside, child_id: "dodo", user_id: "me" }], []);
    assert.deepEqual([back?.me.days.length, back?.me.weekPattern], [7, "odd"]);
  });
});
