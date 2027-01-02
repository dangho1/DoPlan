import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { draftRows, getCustodyShares, getDayParts } from "../lib/calendar/custodyMonth";
import { rollingToDrafts, withHandover, type CustodyDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek, type RollingPlan } from "../lib/calendar/custodyRolling";
import { whoHasColor, withDistinctColors } from "../lib/calendar/guardianColors";

const TODAY = new Date(2026, 11, 28); // a Monday
const days = (list: number[], weekPattern: "all" | "odd" | "even" = "all") => ({
  days: list,
  dayTimeRanges: {},
  weekPattern,
});
const ALL = [0, 1, 2, 3, 4, 5, 6];
const rolling = (plan: RollingPlan) =>
  rollingToDrafts(plan, ["mum", "dad"], {}, null, "2026-12-28");
const shares = (drafts: CustodyDrafts) =>
  Object.fromEntries(
    getCustodyShares(draftRows(drafts, "kid"), TODAY).map(({ id, percent }) => [id, percent]),
  );

describe("how the time is shared", () => {
  test("every other week is half each", () => {
    assert.deepEqual(shares(rolling(everyOtherWeek("2026-12-28", "mum", "dad"))), {
      mum: 50,
      dad: 50,
    });
  });

  test("two days and three days", () => {
    const plan: RollingPlan = {
      kind: "days",
      start: "2026-12-28",
      turns: [
        { guardianId: "mum", days: 2 },
        { guardianId: "dad", days: 3 },
      ],
    };
    assert.deepEqual(shares(rolling(plan)), { mum: 40, dad: 60 });
  });

  test("whole per cent add up to 100", () => {
    const result = shares({ mum: days([0, 1, 2, 3, 4]), dad: days([5, 6]) });
    assert.deepEqual(result, { mum: 71, dad: 29 });
    const three = shares({ mum: days(ALL), dad: days(ALL), gran: days(ALL) });
    assert.equal(Object.values(three).reduce((sum, value) => sum + value, 0), 100);
  });

  test("days without anybody are not given away", () => {
    assert.deepEqual(shares({ mum: days([0]) }), { mum: 14 });
    assert.deepEqual(shares({}), {});
  });
});

describe("who has the child a day", () => {
  const drafts = { mum: days([0, 1]), dad: days([2, 3, 4, 5, 6]) };
  const wednesday = new Date(2026, 11, 30);

  const parts = (date: Date, from: CustodyDrafts) =>
    getDayParts("kid", date, draftRows(from, "kid"), []);

  test("both on the day the child changes hands, also without an agreed time", () => {
    assert.deepEqual(parts(wednesday, drafts), [["mum"], ["dad"]]);
    assert.deepEqual(parts(new Date(2026, 11, 31), drafts), [["dad"]]);
    for (const kind of ["schoolEnd", "custom"] as const) {
      const agreed = withHandover(drafts, { kind, time: "15:00", note: "" });
      assert.deepEqual(parts(wednesday, agreed), [["mum"], ["dad"]]);
      assert.deepEqual(parts(new Date(2026, 11, 31), agreed), [["dad"]]);
    }
  });

  test("having the child together is no handover", () => {
    const shared = { mum: days(ALL), dad: days([2, 3]) };
    assert.deepEqual(parts(new Date(2026, 11, 31), shared), [["dad", "mum"]]);
    // Dad's days are over, but mum had the child all along.
    assert.deepEqual(parts(new Date(2027, 0, 1), shared), [["mum"]]);
  });

  test("nobody the day before", () => {
    assert.deepEqual(parts(wednesday, { dad: days([2]) }), [["dad"]]);
  });

  test("a change for one day wins, and only for that child", () => {
    const change = {
      id: "1",
      child_id: "kid",
      date: "2026-12-30",
      assigned_user_id: "mum",
      assigned_label: null,
      start_time: null,
      end_time: null,
      note: null,
    };
    const rows = draftRows(drafts, "kid");
    assert.deepEqual(getDayParts("kid", wednesday, rows, [change]), [["mum"]]);
    assert.deepEqual(
      getDayParts("kid", wednesday, rows, [{ ...change, child_id: "other" }]),
      [["mum"], ["dad"]],
    );
  });
});

describe("colours", () => {
  const GREEN = "#2E6B55";

  test("a picked colour is the one that shows, also to whoever picked it", () => {
    const people = [
      { id: "andy", color: "#CC79A7" },
      { id: "mum", color: null },
    ];
    for (const looking of ["andy", "mum"]) {
      assert.equal(withDistinctColors(people, looking, GREEN)[0].color, "#CC79A7");
    }
    assert.equal(withDistinctColors(people, "mum", GREEN)[1].color, GREEN);
  });

  test("a pick goes before the green of whoever has not picked", () => {
    const [dad, me] = withDistinctColors(
      [
        { id: "dad", color: "#1B7837" },
        { id: "me", color: null },
      ],
      "me",
      GREEN,
    );
    assert.equal(dad.color, "#1B7837");
    assert.notEqual(me.color, GREEN);
  });

  test("two who picked the same look different, and whoever looks keeps theirs", () => {
    const people = [
      { id: "mum", color: "#56B4E9" },
      { id: "me", color: "#56B4E9" },
    ];
    const [mum, me] = withDistinctColors(people, "me", GREEN);
    assert.equal(me.color, "#56B4E9");
    assert.notEqual(mum.color, "#56B4E9");
  });

  test("done twice, it stays the same", () => {
    const people = ["a", "b", "me", "c"].map((id) => ({ id, color: id === "b" ? "#0072B2" : null }));
    const once = withDistinctColors(people, "me", GREEN);
    assert.equal(new Set(once.map(({ color }) => color)).size, 4);
    assert.deepEqual(withDistinctColors(once, "me", GREEN), once);
  });

  test("a colour that somebody has, or nearly, is taken", () => {
    const people = [{ id: "dad", color: "#009E73" }, { id: "mum", color: null }];
    assert.equal(whoHasColor(people, "#009E73")?.id, "dad");
    assert.equal(whoHasColor(people, "#00838F")?.id, "dad");
    assert.equal(whoHasColor(people, "#CC79A7"), undefined);
  });

  test("the order of the list does not matter", () => {
    const people = [
      { id: "a", color: "#0072B2" },
      { id: "b", color: "#0072B2" },
    ];
    assert.deepEqual(
      withDistinctColors(people, "me", GREEN),
      withDistinctColors([...people].reverse(), "me", GREEN).reverse(),
    );
  });
});
