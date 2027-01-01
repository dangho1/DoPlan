import { leaveDrafts } from "../lib/householdProposal";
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
import { sameDrafts, scheduleDrafts } from "../lib/copyChild";
import {
  checkScheduleRequest,
  ScheduleChanged,
  scheduleGroup,
  firstSchedule,
  fromChosen,
  isFirstSchedule,
  proposalKey,
  toChosen,
} from "../lib/scheduleTalk";
import { mySchedule, otherParentId } from "../lib/startGuide";

const TODAY = "2026-12-24";
const MONDAY = "2026-12-21";
const BOTH = ["thai", "andy"];
const nobody = { days: [], dayTimeRanges: {}, weekPattern: "all" as const };
const at = { ...DEFAULT_HANDOVER, kind: "custom" as const, time: "17:00" };

const begun = (): CustodyDrafts => ({
  thai: mySchedule(
    {
      drafts: {},
      rolling: everyOtherWeek(MONDAY, "thai", otherParentId("Den andra föräldern")),
      handover: at,
    },
    "thai",
    TODAY,
  )!,
  andy: nobody,
});
const ownerOn = (drafts: CustodyDrafts, day: number) =>
  getCustodySlots("", new Date(2026, 11, day), draftRows(drafts), []).flatMap(({ owners }) => owners);
/** As it comes back from the database. */
const saved = (drafts: CustodyDrafts) =>
  scheduleDrafts(
    JSON.parse(JSON.stringify(draftRows(drafts))) as ReturnType<typeof draftRows> as never,
    BOTH,
  );

describe("agreeing on the first schedule", () => {
  test("both see the same one, and who filled it in", () => {
    const mine = firstSchedule(begun(), "thai", "andy")!;
    const theirs = firstSchedule(begun(), "andy", "thai")!;
    assert.equal(mine.by, "thai");
    assert.equal(theirs.by, "thai");
    // So a yes from the other one is known to be a yes.
    assert.equal(sameDrafts(mine.drafts, theirs.drafts), true);
    assert.deepEqual(ownerOn(theirs.drafts, 29), ["andy"]);
  });

  test("nothing changed is the same schedule", () => {
    const { drafts } = firstSchedule(begun(), "andy", "thai")!;
    assert.equal(sameDrafts(fromChosen(toChosen(drafts), drafts, BOTH, TODAY), drafts), true);
    assert.equal(getDraftsHandover(fromChosen(toChosen(drafts), drafts, BOTH, TODAY))?.time, "17:00");
  });

  test("something else is not taken for a yes, and can be changed back again", () => {
    const { drafts } = firstSchedule(begun(), "andy", "thai")!;
    const other = fromChosen(
      { ...toChosen(drafts), rolling: everyOtherWeek(MONDAY, "andy", "thai") },
      drafts,
      BOTH,
      TODAY,
    );
    assert.equal(sameDrafts(other, drafts), false);
    assert.deepEqual(ownerOn(other, 29), ["thai"]);
    assert.equal(JSON.stringify(other).includes("override:label"), false);

    const again = fromChosen(
      { ...toChosen(other), rolling: everyOtherWeek(MONDAY, "thai", "andy") },
      drafts,
      BOTH,
      TODAY,
    );
    assert.equal(sameDrafts(again, drafts), true);
  });

  test("days of the week instead of turns", () => {
    const { drafts } = firstSchedule(begun(), "andy", "thai")!;
    const other = fromChosen(
      {
        drafts: planToDrafts(
          { kind: "weekdays", owners: [0, 1, 2, 3, 4, 5, 6].map((day) => (day < 3 ? "andy" : "thai")) },
          BOTH,
        ),
        rolling: null,
        handover: DEFAULT_HANDOVER,
      },
      drafts,
      BOTH,
      TODAY,
    );
    assert.equal(getDraftsRolling(other), null);
    assert.deepEqual(other.andy.days, [0, 1, 2]);
    assert.deepEqual(other.thai.days, [3, 4, 5, 6]);
  });

  test("it is over when they agree", () => {
    assert.equal(isFirstSchedule(begun(), "andy", "thai"), true);
    assert.equal(isFirstSchedule({ thai: nobody, andy: nobody }, "andy", "thai"), true);
    const agreed = saved(firstSchedule(begun(), "andy", "thai")!.drafts);
    assert.equal(isFirstSchedule(agreed, "andy", "thai"), false);
    assert.equal(isFirstSchedule(agreed, "thai", "andy"), false);
  });

  test("the same for two children is one question", () => {
    const { drafts } = firstSchedule(begun(), "thai", "andy")!;
    const one = { requested_by: "thai", proposed_schedules: drafts };
    assert.equal(proposalKey(one), proposalKey({ ...one }));
    assert.notEqual(proposalKey(one), proposalKey({ ...one, requested_by: "andy" }));
  });
});

describe("answering the schedule that was shown", () => {
  const first = firstSchedule(begun(), "thai", "andy")!;
  const proposal = first.drafts;
  const original = { id: "original", proposed_schedules: proposal };
  const replacement = { ...original, id: "replacement" };

  test("only the child with a matching first schedule is approved automatically", () => {
    const group = (plan: typeof first | null) =>
      scheduleGroup(plan, "thai", "andy", proposal, true, true);
    const matching = group(first);
    const different = group({ ...first, drafts: { thai: nobody, andy: nobody } });
    assert.equal(matching.isAgreed, true);
    assert.equal(different.isAgreed, false);
    assert.notEqual(matching.key, different.key);
    assert.equal(group(null).key, different.key);
    assert.equal(group(first).key, matching.key);
  });

  test("leaving a child is never answered on its own", () => {
    const drafts = leaveDrafts("andy", ["thai", "andy"]);
    const filled = { by: "thai", drafts };
    assert.equal(scheduleGroup(filled, "thai", "andy", drafts, true, true).isAgreed, false);
  });

  test("a replacement, withdrawal or overlapping proposal requires another look", () => {
    checkScheduleRequest(original.id, proposal, [original]);
    for (const rows of [[], [replacement], [original, replacement], [{ ...original, proposed_schedules: {} }]]) {
      assert.throws(() => checkScheduleRequest(original.id, proposal, rows), ScheduleChanged);
    }
  });

  test("a start guide answer cannot overwrite a newly arrived proposal", () => {
    checkScheduleRequest(undefined, proposal, []);
    assert.throws(() => checkScheduleRequest(undefined, proposal, [original]), ScheduleChanged);
  });
});
