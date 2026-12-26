import assert from "node:assert/strict";
import { test } from "node:test";
import { pausedOccurrences } from "../lib/calendar/breaks";
import { cancelledType, isCancelled, restoredType } from "../lib/calendar/cancelled";
import { eventsTogether } from "../lib/calendar/eventsTogether";
import {
  indexOccurrenceExceptions,
  resolveCancelled,
  resolveOccurrence,
} from "../lib/calendar/exceptions";

test("an event called off comes back as what it was", () => {
  for (const type of ["scheduled", "imported"]) {
    assert.equal(isCancelled({ event_type: type }), false);
    assert.equal(isCancelled({ event_type: cancelledType(type) }), true);
    assert.equal(restoredType(cancelledType(type)), type);
  }
  assert.equal(cancelledType(cancelledType("imported")), "cancelled_imported");
  assert.equal(restoredType(cancelledType(null)), "scheduled");
  assert.equal(isCancelled({ event_type: null }), false);
});

const base = { name: "Simning", start: "17:00", end: "18:00" };
const row = {
  activity_id: "a",
  occurrence_date: "2027-01-04",
  is_cancelled: true,
  activity_name: null,
  start_time: "16:00:00",
  end_time: null,
};

test("a day called off is shown with the times it had, but does not take place", () => {
  const exceptions = indexOccurrenceExceptions([row]);
  assert.equal(resolveOccurrence("a", "2027-01-04", base, exceptions), null);
  assert.deepEqual(resolveCancelled("a", "2027-01-04", base, exceptions), {
    name: "Simning",
    start: "16:00",
    end: "18:00",
  });
  assert.equal(resolveCancelled("a", "2027-01-11", base, exceptions), null);
});

test("what a break pauses is not shown as called off", () => {
  const paused = pausedOccurrences(
    [{ id: "a", child_id: "c" }],
    [{ child_id: "c", start_time: "2027-01-04T00:00:00", end_time: "2027-01-04T23:59:00" }],
  );
  const exceptions = indexOccurrenceExceptions([row, ...paused]);
  assert.equal(resolveCancelled("a", "2027-01-04", base, exceptions), null);
});

test("called off for one child only, it is no longer one line for both", () => {
  const event = (childId: string, isCancelledToo: boolean) => ({
    childId,
    childName: childId,
    title: "Kalas",
    startLabel: "10:00",
    endLabel: "11:00",
    isRecurring: false,
    isPending: false,
    isCancelled: isCancelledToo,
    sentAt: "2026-12-01",
    people: [{ rowId: childId, childId, name: childId, color: "" }],
    source: {},
  });
  assert.equal(eventsTogether([event("a", true), event("b", true)]).length, 1);
  assert.equal(eventsTogether([event("a", true), event("b", false)]).length, 2);
});
