import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getDraftsHandover, withHandover, type CustodyDrafts } from "../lib/calendar/custodyPlan";
import { DEFAULT_HANDOVER, readHandover, sameHandover } from "../lib/calendar/handover";
import { parseDayTimeRanges } from "../lib/calendar/utils";
import { sameDrafts, scheduleDrafts } from "../lib/copyChild";

const at = (start: string, end = "23:59") => ({ start, end });
const drafts = (range = at("00:00")): CustodyDrafts => ({
  me: { days: [0], dayTimeRanges: { 0: range }, weekPattern: "all" },
  erik: { days: [], dayTimeRanges: {}, weekPattern: "all" },
});
const five = { kind: "custom", time: "17:00", note: " by the school " } as const;

describe("a handover saved with the schedule", () => {
  test("goes with whole days, and comes back the same", () => {
    const saved = withHandover(drafts(), five);
    assert.deepEqual(getDraftsHandover(saved), { ...five, note: "by the school" });
    assert.equal(saved.erik.dayTimeRanges.handover, undefined);
    const parsed = parseDayTimeRanges(JSON.parse(JSON.stringify(saved.me.dayTimeRanges)));
    assert.deepEqual(parsed, saved.me.dayTimeRanges);
  });

  test("is voluntary, and can be taken away", () => {
    assert.deepEqual(withHandover(drafts(), DEFAULT_HANDOVER), drafts());
    assert.deepEqual(withHandover(withHandover(drafts(), five), DEFAULT_HANDOVER), drafts());
  });

  test("does not go with a schedule that has its own times", () => {
    assert.equal(getDraftsHandover(withHandover(drafts(at("08:00")), five)), null);
  });

  test("nonsense is no rule", () => {
    for (const value of [null, 1, {}, { kind: "none", time: "17:00" }, { kind: "custom", time: "25:00" }]) {
      assert.equal(readHandover(value), null);
    }
  });

  test("the time only matters when it is used", () => {
    const school = { kind: "schoolEnd", time: "17:00", note: "" } as const;
    assert.equal(sameHandover(school, { ...school, time: "18:00" }), true);
    assert.equal(sameHandover(five, { ...five, time: "18:00" }), false);
    assert.equal(sameHandover(null, DEFAULT_HANDOVER), true);
  });

  test("is copied to another child with the schedule", () => {
    const row = {
      user_id: "me",
      days_of_week: [0],
      day_time_ranges: withHandover(drafts(), five).me.dayTimeRanges,
      week_pattern: "all",
    };
    const copy = scheduleDrafts([row], ["me", "erik"]);
    assert.deepEqual(getDraftsHandover(copy), { ...five, note: "by the school" });
    assert.equal(sameDrafts(copy, drafts()), false);
  });
});
