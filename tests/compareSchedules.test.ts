import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { compareSchedules } from "../lib/calendar/compareSchedules";
import {
  planToDrafts,
  rollingToDrafts,
  withHandover,
  type CustodyDrafts,
} from "../lib/calendar/custodyPlan";

const IDS = ["me", "erik"];
const THURSDAY = new Date(2026, 11, 24);
const days = (letters: string): CustodyDrafts =>
  planToDrafts(
    {
      kind: "weekdays",
      owners: [...letters].map((l) => (l === "m" ? "me" : l === "e" ? "erik" : null)),
    },
    IDS,
  );
const saved = (drafts: CustodyDrafts) =>
  Object.entries(drafts)
    .filter(([, draft]) => draft.days.length > 0)
    .map(([user_id, draft]) => ({
      user_id,
      days_of_week: draft.days,
      day_time_ranges: draft.dayTimeRanges,
      week_pattern: draft.weekPattern,
    }));
const changed = (compare: ReturnType<typeof compareSchedules>, date: Date) =>
  compare.week(date).map((day) => (day.changed ? "x" : ".")).join("");

describe("a proposed schedule next to the one that applies", () => {
  test("only the days that get someone else are marked", () => {
    const compare = compareSchedules(saved(days("mmmmeee")), days("mmeeeee"));
    assert.equal(changed(compare, THURSDAY), "..xx...");
    assert.deepEqual(compare.week(THURSDAY)[2], {
      date: new Date(2026, 11, 23),
      now: ["me"],
      proposed: ["erik"],
      changed: true,
      times: null,
    });
    assert.deepEqual(compare.firstChange(THURSDAY), THURSDAY);
    assert.deepEqual(compare.firstChange(new Date(2026, 11, 25)), new Date(2026, 11, 30));
  });

  test("the same schedule changes nothing", () => {
    const compare = compareSchedules(saved(days("mmmmeee")), days("mmmmeee"));
    assert.equal(changed(compare, THURSDAY), ".......");
    assert.equal(compare.firstChange(THURSDAY), null);
  });

  test("turns change nothing before they start", () => {
    const current = days("mmmmmmm");
    const proposal = rollingToDrafts(
      {
        kind: "days",
        start: "2027-03-02",
        turns: [
          { guardianId: "erik", days: 3 },
          { guardianId: "me", days: 2 },
        ],
      },
      IDS,
      current,
      null,
      "2026-12-24",
    );
    const compare = compareSchedules(saved(current), proposal);
    const start = new Date(2027, 2, 2);
    assert.deepEqual(compare.firstChange(THURSDAY), start);
    assert.equal(changed(compare, THURSDAY), ".......");
    assert.equal(changed(compare, start), ".xxx..x");
  });

  test("a first schedule and one that is taken away", () => {
    const first = compareSchedules([], days("mmmmeee"));
    assert.equal(changed(first, THURSDAY), "xxxxxxx");
    assert.deepEqual(first.week(THURSDAY)[0].now, []);
    const gone = compareSchedules(saved(days("mmmmeee")), {});
    assert.deepEqual(gone.week(THURSDAY)[0].proposed, []);
  });

  test("another handover time is told as times, not as people", () => {
    const at = (time: string) =>
      withHandover(days("mmmmeee"), { kind: "custom", time, note: "" } as never);
    const compare = compareSchedules(saved(at("15:00")), at("17:00"));
    const friday = compare.week(THURSDAY)[4];
    assert.deepEqual(friday.now, ["me", "erik"]);
    assert.deepEqual(friday.times, { now: [15 * 60], proposed: [17 * 60] });
    assert.equal(changed(compare, THURSDAY), "x...x..");
  });

  test("a proposal that makes no sense does not break the picture", () => {
    const compare = compareSchedules(saved(days("mmmmeee")), { me: {}, erik: null } as never);
    assert.equal(compare.week(THURSDAY).length, 7);
  });
});
