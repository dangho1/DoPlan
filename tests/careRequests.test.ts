import assert from "node:assert/strict";
import { test } from "node:test";
import { splitOverDays } from "../lib/calendar/custodyRequests";
import { getCareSpan, getCareView, type CareRequest } from "../lib/careRequests";

const care = (changes: Partial<CareRequest> = {}): CareRequest => ({
  id: "1",
  requested_by: "me",
  child_ids: ["dodo"],
  child_names: "DoDo",
  days: splitOverDays({ from: "2026-12-28", to: "2026-12-30" }, null),
  note: null,
  status: "open",
  accepted_by: null,
  declined_by: [],
  approval: null,
  ...changes,
});
const view = (request: CareRequest, userId: string, kidOf: string[] = [], today = "2026-12-26") =>
  getCareView(request, { userId, memberIds: ["me", "andy", "daisy"], kidOf, today });

test("the days and times come back as they were asked", () => {
  const range = { from: "2026-12-28", to: "2026-12-30" };
  assert.deepEqual(getCareSpan(splitOverDays(range, null)), { range, times: null });
  const times = { start: "16:00", end: "10:00" };
  assert.deepEqual(getCareSpan(splitOverDays(range, times)), { range, times });
  const day = { from: "2026-12-28", to: "2026-12-28" };
  assert.deepEqual(getCareSpan(splitOverDays(day, { start: "08:00", end: "12:00" })), {
    range: day,
    times: { start: "08:00", end: "12:00" },
  });
});

test("the others answer, not whoever asked or the child", () => {
  assert.deepEqual(view(care(), "andy"), { state: "open", canAnswer: true, saidNo: false });
  assert.deepEqual(view(care(), "me"), { state: "open", canAnswer: false, saidNo: false });
  assert.deepEqual(view(care(), "daisy", ["dodo"]), {
    state: "open",
    canAnswer: false,
    saidNo: false,
  });
});

test("a no can become a yes until everyone knows the answer", () => {
  assert.deepEqual(view(care({ declined_by: ["andy"] }), "andy"), {
    state: "open",
    canAnswer: true,
    saidNo: true,
  });
  assert.equal(view(care({ declined_by: ["andy"] }), "me").state, "open");
  assert.equal(view(care({ declined_by: ["andy", "daisy"] }), "me").state, "nobody");
});

test("what became of it", () => {
  assert.equal(view(care({ status: "accepted" }), "me").state, "accepted");
  assert.equal(view(care({ status: "accepted", approval: "pending" }), "me").state, "waiting");
  assert.equal(view(care({ status: "accepted", approval: "rejected" }), "me").state, "rejected");
  assert.equal(view(care({ status: "cancelled" }), "andy").state, "cancelled");
  assert.equal(view(care(), "andy", [], "2026-12-30").state, "open");
  assert.equal(view(care(), "andy", [], "2026-12-31").state, "past");
});
