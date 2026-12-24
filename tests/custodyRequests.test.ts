import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  applyOverrideToSpans,
  canAskSomeoneElse,
  getCounteredRequest,
  getOverrideAssignee,
  getOverrideSpans,
  groupOverrideRequests,
  needsOverrideApproval,
  peopleToAsk,
  requestsAwaitingMe,
  requestsSentByMe,
  splitOverDays,
} from "../lib/calendar/custodyRequests";
import type { CustodyOverrideRequest } from "../lib/calendar/types";

const request = (patch: Partial<CustodyOverrideRequest>): CustodyOverrideRequest => ({
  id: "r1",
  child_id: "c1",
  date: "2026-12-10",
  is_removal: false,
  assigned_user_id: "me",
  assigned_label: null,
  start_time: null,
  end_time: null,
  note: null,
  requested_by: "me",
  status: "pending",
  created_at: null,
  ...patch,
});

describe("needsOverrideApproval", () => {
  test("a sole guardian has nobody to ask", () => {
    assert.equal(needsOverrideApproval(0), false);
    assert.equal(needsOverrideApproval(1), false);
  });

  test("two or more guardians need approval", () => {
    assert.equal(needsOverrideApproval(2), true);
    assert.equal(needsOverrideApproval(3), true);
  });
});

describe("splitOverDays", () => {
  const range = { from: "2026-12-30", to: "2027-01-01" };

  test("whole days, across the new year", () => {
    assert.deepEqual(splitOverDays(range, null), [
      { date: "2026-12-30", start_time: null, end_time: null },
      { date: "2026-12-31", start_time: null, end_time: null },
      { date: "2027-01-01", start_time: null, end_time: null },
    ]);
  });

  test("the times belong to the first and the last day", () => {
    assert.deepEqual(splitOverDays(range, { start: "17:00", end: "18:00" }), [
      { date: "2026-12-30", start_time: "17:00", end_time: "00:00" },
      { date: "2026-12-31", start_time: null, end_time: null },
      { date: "2027-01-01", start_time: "00:00", end_time: "18:00" },
    ]);
    // Until midnight is the rest of the day, and nothing else.
    assert.deepEqual(getOverrideSpans({ start_time: "17:00", end_time: "00:00" }), [
      { startMinutes: 1020, endMinutes: 1440 },
    ]);
  });

  test("a last day that ends as it begins is left out", () => {
    assert.deepEqual(
      splitOverDays(range, { start: "17:00", end: "00:00" }).map((day) => day.date),
      ["2026-12-30", "2026-12-31"],
    );
  });

  test("one day keeps both times", () => {
    assert.deepEqual(
      splitOverDays({ from: "2026-12-30", to: "2026-12-30" }, { start: "15:00", end: "18:00" }),
      [{ date: "2026-12-30", start_time: "15:00", end_time: "18:00" }],
    );
  });
});

describe("groupOverrideRequests", () => {
  const at = "2026-12-24T10:00:00.123456+00:00";
  const sent = (id: string, child_id: string, date: string, patch = {}) =>
    request({ id, child_id, date, created_at: at, ...patch });

  test("the same days for two children, sent together, are one", () => {
    const groups = groupOverrideRequests([
      sent("b2", "c2", "2026-12-31", { start_time: "00:00", end_time: "18:00" }),
      sent("a1", "c1", "2026-12-30", { start_time: "17:00", end_time: "00:00" }),
      sent("a2", "c1", "2026-12-31", { start_time: "00:00", end_time: "18:00" }),
      sent("b1", "c2", "2026-12-30", { start_time: "17:00", end_time: "00:00" }),
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].requests.length, 4);
    assert.deepEqual([...groups[0].childIds].sort(), ["c1", "c2"]);
    assert.deepEqual(groups[0].range, { from: "2026-12-30", to: "2026-12-31" });
    assert.deepEqual(groups[0].times, { start: "17:00", end: "18:00" });
  });

  test("a gap, another moment, another answer or no time sent keeps them apart", () => {
    const count = (...requests: CustodyOverrideRequest[]) =>
      groupOverrideRequests(requests).length;
    const first = sent("1", "c1", "2026-12-30");
    assert.equal(count(first, sent("2", "c1", "2027-01-01")), 2);
    assert.equal(count(first, sent("2", "c1", "2026-12-31", { created_at: "2026-12-24" })), 2);
    assert.equal(count(first, sent("2", "c1", "2026-12-31", { status: "rejected" })), 2);
    assert.equal(
      count(
        request({ id: "1", date: "2026-12-30" }),
        request({ id: "2", date: "2026-12-31" }),
      ),
      2,
    );
  });
});

describe("getOverrideSpans", () => {
  const day = [{ startMinutes: 0, endMinutes: 1440 }];

  test("no window means the whole day", () => {
    assert.deepEqual(getOverrideSpans({ start_time: null, end_time: null }), day);
    assert.deepEqual(getOverrideSpans({ start_time: "09:00", end_time: null }), day);
  });

  test("an empty or invalid window falls back to the whole day", () => {
    assert.deepEqual(getOverrideSpans({ start_time: "09:00", end_time: "09:00" }), day);
    assert.deepEqual(getOverrideSpans({ start_time: "nope", end_time: "10:00" }), day);
  });

  test("a normal window is one span, DB seconds are ignored", () => {
    assert.deepEqual(getOverrideSpans({ start_time: "09:00:00", end_time: "17:30:00" }), [
      { startMinutes: 540, endMinutes: 1050 },
    ]);
  });

  test("a window crossing midnight is split in two", () => {
    assert.deepEqual(getOverrideSpans({ start_time: "22:00", end_time: "06:00" }), [
      { startMinutes: 0, endMinutes: 360 },
      { startMinutes: 1320, endMinutes: 1440 },
    ]);
  });
});

describe("getOverrideAssignee", () => {
  const names: Record<string, string> = { u1: "Andy" };
  const nameOf = (id: string) => names[id];

  test("a guardian", () => {
    assert.deepEqual(
      getOverrideAssignee({ assigned_user_id: "u1", assigned_label: null }, nameOf),
      { kind: "parent", userId: "u1", name: "Andy" },
    );
  });

  test("an unknown guardian still gets a readable name", () => {
    assert.deepEqual(
      getOverrideAssignee({ assigned_user_id: "ghost", assigned_label: null }, nameOf),
      { kind: "parent", userId: "ghost", name: "Guardian" },
    );
  });

  test("a non-app person", () => {
    assert.deepEqual(
      getOverrideAssignee({ assigned_user_id: null, assigned_label: " Aunt Lisa " }, nameOf),
      { kind: "other", name: "Aunt Lisa" },
    );
  });

  test("nobody", () => {
    assert.deepEqual(
      getOverrideAssignee({ assigned_user_id: null, assigned_label: "  " }, nameOf),
      { kind: "none" },
    );
  });
});

describe("request ownership", () => {
  const mine = request({ id: "mine", requested_by: "me" });
  const theirs = request({ id: "theirs", requested_by: "andy" });
  const decided = request({ id: "done", requested_by: "andy", status: "approved" });
  const all = [mine, theirs, decided];

  test("only requests from the other guardian await my decision", () => {
    assert.deepEqual(requestsAwaitingMe(all, "me").map((r) => r.id), ["theirs"]);
  });

  test("only my own pending requests are 'sent by me'", () => {
    assert.deepEqual(requestsSentByMe(all, "me").map((r) => r.id), ["mine"]);
  });

  test("nothing is attributed before the user is known", () => {
    assert.deepEqual(requestsAwaitingMe(all, undefined), []);
    assert.deepEqual(requestsSentByMe(all, undefined), []);
  });
});

describe("applyOverrideToSpans", () => {
  const dad = { startMinutes: 0, endMinutes: 1440, userId: "dad" };

  test("a whole-day override replaces the weekly schedule", () => {
    assert.deepEqual(
      applyOverrideToSpans([dad], [{ startMinutes: 0, endMinutes: 1440 }], "mum"),
      [{ startMinutes: 0, endMinutes: 1440, userId: "mum" }],
    );
  });

  test("a time-window override only takes over that window", () => {
    assert.deepEqual(
      applyOverrideToSpans([dad], [{ startMinutes: 540, endMinutes: 1020 }], "mum"),
      [
        { startMinutes: 0, endMinutes: 540, userId: "dad" },
        { startMinutes: 1020, endMinutes: 1440, userId: "dad" },
        { startMinutes: 540, endMinutes: 1020, userId: "mum" },
      ],
    );
  });

  test("with no schedule the override stands alone", () => {
    assert.deepEqual(
      applyOverrideToSpans([], [{ startMinutes: 600, endMinutes: 720 }], "mum"),
      [{ startMinutes: 600, endMinutes: 720, userId: "mum" }],
    );
  });

  test("a schedule span outside the window is kept whole", () => {
    const evening = { startMinutes: 1080, endMinutes: 1320, userId: "dad" };
    assert.deepEqual(
      applyOverrideToSpans([evening], [{ startMinutes: 0, endMinutes: 360 }], "mum"),
      [evening, { startMinutes: 0, endMinutes: 360, userId: "mum" }],
    );
  });

  test("an override covering a span exactly removes it", () => {
    const morning = { startMinutes: 480, endMinutes: 600, userId: "dad" };
    assert.deepEqual(
      applyOverrideToSpans([morning], [{ startMinutes: 480, endMinutes: 600 }], "mum"),
      [{ startMinutes: 480, endMinutes: 600, userId: "mum" }],
    );
  });

  test("an override window crossing midnight is two cuts", () => {
    const result = applyOverrideToSpans(
      [dad],
      [
        { startMinutes: 0, endMinutes: 360 },
        { startMinutes: 1320, endMinutes: 1440 },
      ],
      "mum",
    );
    assert.deepEqual(
      result.filter((span) => span.userId === "dad"),
      [{ startMinutes: 360, endMinutes: 1320, userId: "dad" }],
    );
    assert.equal(result.filter((span) => span.userId === "mum").length, 2);
  });
});

describe("suggesting another time", () => {
  const asked = request({
    id: "asked",
    assigned_user_id: "andy",
    start_time: "15:00",
    end_time: "18:00",
    status: "rejected",
    created_at: "2026-12-01T10:00:00Z",
    reviewed_by: "andy",
    reviewed_at: "2026-12-01T12:00:00Z",
  });
  const counter = request({
    id: "counter",
    requested_by: "andy",
    assigned_user_id: "andy",
    created_at: "2026-12-01T12:00:01Z",
  });

  test("a request right after declining answers the declined one", () => {
    assert.equal(getCounteredRequest(counter, [asked])?.id, "asked");
  });

  test("another day, child, person or a much later request does not", () => {
    for (const patch of [
      { date: "2026-12-11" },
      { child_id: "c2" },
      { requested_by: "lisa" },
      { requested_by: "me" },
      { created_at: "2026-12-01T13:00:00Z" },
      { created_at: "2026-12-01T11:59:00Z" },
    ]) {
      assert.equal(getCounteredRequest({ ...counter, ...patch }, [asked]), undefined);
    }
    assert.equal(getCounteredRequest(counter, [{ ...asked, status: "approved" }]), undefined);
  });

  test("the sender can ask someone else until something newer exists", () => {
    assert.equal(canAskSomeoneElse(asked, [asked], "me", "2026-12-10"), true);
    assert.equal(canAskSomeoneElse(asked, [asked, counter], "me", "2026-12-10"), false);
    assert.equal(canAskSomeoneElse(asked, [asked], "andy", "2026-12-10"), false);
    assert.equal(canAskSomeoneElse(asked, [asked], "me", "2026-12-11"), false);
    assert.equal(
      canAskSomeoneElse({ ...asked, status: "approved" }, [], "me", "2026-12-10"),
      false,
    );
    assert.equal(
      canAskSomeoneElse({ ...asked, assigned_user_id: "me" }, [], "me", "2026-12-10"),
      false,
    );
  });

  test("only adults who were not asked before can be asked", () => {
    const people = [
      { userId: "me", age: 40 },
      { userId: "andy", age: 41 },
      { userId: "grandma", age: 70 },
      { userId: "sister", age: 17 },
      { userId: "adult", age: 18 },
      { userId: "unknown", age: null },
    ];
    assert.deepEqual(
      peopleToAsk(people, ["me", "andy", null]).map((person) => person.userId),
      ["grandma", "adult", "unknown"],
    );
  });
});
