import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getCustodySlots } from "../lib/calendar/custodyDay";
import { draftRows } from "../lib/calendar/custodyMonth";
import {
  getDraftsHandover,
  getDraftsRolling,
  planToDrafts,
  type CustodyDrafts,
} from "../lib/calendar/custodyPlan";
import { everyOtherWeek } from "../lib/calendar/custodyRolling";
import { DEFAULT_HANDOVER } from "../lib/calendar/handover";
import {
  addName,
  mySchedule,
  otherParentId,
  restOfTheTime,
  withOtherParent,
  withTheRest,
} from "../lib/startGuide";

const TODAY = "2026-12-24";
const MONDAY = "2026-12-21";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const OTHER = otherParentId("Den andra föräldern");
const nobody = { days: [], dayTimeRanges: {}, weekPattern: "all" as const };

const days = (mine: number[]) =>
  mySchedule(
    {
      drafts: planToDrafts(
        { kind: "weekdays", owners: ALL.map((day) => (mine.includes(day) ? "me" : OTHER)) },
        ["me", OTHER],
      ),
      rolling: null,
      handover: DEFAULT_HANDOVER,
    },
    "me",
    TODAY,
  );
const weeks = (first: string, second: string) =>
  mySchedule(
    { drafts: {}, rolling: everyOtherWeek(MONDAY, first, second), handover: DEFAULT_HANDOVER },
    "me",
    TODAY,
  );
const ownerOn = (drafts: CustodyDrafts, day: number) =>
  getCustodySlots("", new Date(2026, 11, day), draftRows(drafts), []).flatMap(({ owners }) => owners);

describe("the start guide", () => {
  test("nothing to save until something is chosen", () => {
    assert.equal(
      mySchedule({ drafts: {}, rolling: null, handover: DEFAULT_HANDOVER }, "me", TODAY),
      null,
    );
    assert.equal(days([]), null);
  });

  test("certain days save only your own", () => {
    assert.deepEqual(days([0, 4])?.days, [0, 4]);
  });

  test("every other week shows both parents, whoever begins", () => {
    for (const [first, second] of [["me", OTHER], [OTHER, "me"]]) {
      const mine = weeks(first, second)!;
      assert.deepEqual(ownerOn({ me: mine }, 22), [first]);
      assert.deepEqual(ownerOn({ me: mine }, 29), [second]);
      // Nobody before it starts.
      assert.deepEqual(ownerOn({ me: mine }, 20), []);
    }
  });

  test("a handover goes with it", () => {
    const handover = { ...DEFAULT_HANDOVER, kind: "custom" as const, time: "17:00" };
    const mine = mySchedule(
      { drafts: {}, rolling: everyOtherWeek(MONDAY, "me", OTHER), handover },
      "me",
      TODAY,
    )!;
    assert.equal(getDraftsHandover({ me: mine })?.kind, "custom");
  });

  test("whoever joins takes the other parent's turns", () => {
    const drafts = { me: weeks(OTHER, "me")!, erik: nobody };
    const proposed = withTheRest(drafts, "me", "erik")!;
    assert.deepEqual(ownerOn(proposed, 22), ["erik"]);
    assert.deepEqual(ownerOn(proposed, 29), ["me"]);
    // Asked once: there is nobody left to fill in for.
    assert.equal(withTheRest(proposed, "me", "erik"), null);
    assert.equal(withOtherParent(null, "erik"), null);
    const rolling = getDraftsRolling(drafts);
    assert.equal(withOtherParent(rolling, undefined), rolling);
  });

  test("the other parent gets the rest of the days", () => {
    const mine = days([0, 1])!;
    assert.deepEqual(withTheRest({ me: mine, erik: nobody }, "me", "erik")?.erik.days, [2, 3, 4, 5, 6]);
    assert.equal(withTheRest({ me: mine, erik: days([2])! }, "me", "erik"), null);
    assert.equal(withTheRest({ me: nobody, erik: nobody }, "me", "erik"), null);
    // Odd and even weeks, as older versions of the guide saved them.
    const odd = restOfTheTime({ ...days(ALL)!, weekPattern: "odd" });
    assert.equal(odd?.weekPattern, "even");
    assert.deepEqual(odd?.days, ALL);
  });

  test("nothing is guessed when it is not plain", () => {
    assert.equal(restOfTheTime(days(ALL)!), null);
    const some = days([0, 1])!;
    assert.equal(restOfTheTime({ ...some, weekPattern: "odd" }), null);
    assert.equal(
      restOfTheTime({ ...some, dayTimeRanges: { ...some.dayTimeRanges, 0: { start: "08:00", end: "14:00" } } }),
      null,
    );
  });

  test("names are tidied and kept apart", () => {
    assert.deepEqual(addName(["Alva"], "  Bo  Erik "), ["Alva", "Bo Erik"]);
    assert.deepEqual(addName(["Alva"], "  "), ["Alva"]);
    assert.equal(addName(["Alva"], "alva"), "duplicate");
  });
});
