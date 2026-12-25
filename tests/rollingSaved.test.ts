import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getCustodySlots, getHandoverRule } from "../lib/calendar/custodyDay";
import {
  getDraftsHandover,
  getDraftsRolling,
  planToDrafts,
  rollingToDrafts,
  withHandover,
  type CustodyDrafts,
} from "../lib/calendar/custodyPlan";
import { plainRolling, readRolling, sameRolling, type RollingPlan } from "../lib/calendar/rollingPlan";
import { parseDayTimeRanges } from "../lib/calendar/utils";
import { sameDrafts, scheduleDrafts } from "../lib/copyChild";
import { restOfTheTime } from "../lib/startGuide";

const TODAY = "2026-12-24";
const IDS = ["me", "erik"];
const turns = (start: string, mine = 2, his = 3): RollingPlan => ({
  kind: "days",
  start,
  turns: [
    { guardianId: "me", days: mine },
    { guardianId: "erik", days: his },
  ],
});
const nobody: CustodyDrafts = planToDrafts({ kind: "weekdays", owners: Array(7).fill(null) }, IDS);
const always = (id: string) => planToDrafts({ kind: "weekdays", owners: Array(7).fill(id) }, IDS);

/** As the database gives it back. */
const saved = (drafts: CustodyDrafts) =>
  Object.entries(JSON.parse(JSON.stringify(drafts)) as CustodyDrafts)
    .filter(([, draft]) => draft.days.length > 0)
    .map(([user_id, draft]) => ({
      child_id: "c",
      user_id,
      days_of_week: draft.days,
      day_time_ranges: parseDayTimeRanges(draft.dayTimeRanges),
      week_pattern: draft.weekPattern,
    }));
const owners = (drafts: CustodyDrafts, from: Date, count: number) =>
  Array.from({ length: count }, (_, index) =>
    (getCustodySlots("c", new Date(from.getFullYear(), from.getMonth(), from.getDate() + index), saved(drafts), [])[0]
      ?.owners ?? ["-"])
      .map((id) => id[0])
      .join("+"),
  ).join("");

describe("a rolling schedule that is saved", () => {
  test("the turns decide from the start, and what applied before does until then", () => {
    const drafts = rollingToDrafts(turns("2026-12-28"), IDS, always("erik"), null, TODAY);
    assert.equal(owners(drafts, new Date(2026, 11, 26), 9), "eemmeeemm");
  });

  test("a first schedule has nobody before it starts", () => {
    const drafts = rollingToDrafts(turns("2026-12-28"), IDS, nobody, null, TODAY);
    assert.equal(owners(drafts, new Date(2026, 11, 26), 5), "--mme");
  });

  test("a new one keeps the old until it starts", () => {
    const first = rollingToDrafts(turns("2026-12-20", 1, 1), IDS, nobody, null, TODAY);
    const second = rollingToDrafts(turns("2026-12-28"), IDS, first, getDraftsRolling(first), TODAY);
    assert.equal(owners(second, new Date(2026, 11, 19), 13), "-memememe" + "mmee");
    // Changed again before it began: still the first one until then.
    const third = rollingToDrafts(turns("2026-12-29"), IDS, second, getDraftsRolling(second), TODAY);
    assert.equal(owners(third, new Date(2026, 11, 26), 6), "mem" + "mme");
  });

  test("goes with an agreed handover, also after a schedule with its own times", () => {
    const old = always("erik");
    old.erik.dayTimeRanges[0] = { start: "08:00", end: "20:00" };
    const drafts = withHandover(rollingToDrafts(turns("2026-12-30"), IDS, old, null, TODAY), {
      kind: "custom",
      time: "17:00",
      note: "",
    });
    assert.equal(getDraftsHandover(drafts)?.time, "17:00");
    const day = new Date(2027, 0, 1);
    assert.equal(getHandoverRule("c", day, saved(drafts), [])?.kind, "custom");
    assert.deepEqual(getCustodySlots("c", day, saved(drafts), []), [
      { start: 0, end: 1020, owners: ["me"] },
      { start: 1020, end: 1440, owners: ["erik"] },
    ]);
  });

  test("reads the same whatever order the database keeps it in", () => {
    const jumbled = { turns: [{ days: 2, guardianId: "me" }, { days: 3, guardianId: "erik" }], start: "2026-12-28", kind: "days" };
    assert.equal(sameRolling(readRolling(jumbled), turns("2026-12-28")), true);
    assert.deepEqual(plainRolling(readRolling({ ...jumbled, nothingBefore: true })), turns("2026-12-28"));
    for (const bad of [null, {}, { ...jumbled, start: "soon" }, { ...jumbled, turns: [] }, { ...jumbled, turns: [{ days: 0, guardianId: "me" }, null] }]) {
      assert.equal(readRolling(bad), null);
    }
  });

  test("is copied to another child, and leaves no time over to ask about", () => {
    const drafts = rollingToDrafts(turns("2026-12-28"), IDS, nobody, null, TODAY);
    const copy = scheduleDrafts(saved(drafts), IDS);
    assert.equal(sameDrafts(copy, drafts), true);
    assert.equal(sameDrafts(copy, always("me")), false);
    assert.equal(restOfTheTime(drafts.me), null);
  });
});
