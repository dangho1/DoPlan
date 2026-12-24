import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { eventsTogether } from "../lib/calendar/eventsTogether";
import { PERSONAL_ID } from "../lib/calendar/personal";

const event = (childId: string, patch = {}) => ({
  childId,
  childName: childId,
  title: "Football",
  startLabel: "15:00",
  endLabel: "16:00",
  isRecurring: false,
  isPending: false,
  isDeclined: false,
  sentAt: "2026-12-24T10:00:00.123456+00:00" as string | null,
  people: [{ rowId: `row-${childId}`, childId, name: childId, color: "#000" }],
  source: {},
  ...patch,
});
const names = (events: ReturnType<typeof event>[]) =>
  eventsTogether(events).map(({ childName }) => childName);

describe("eventsTogether", () => {
  test("an event for several is one, with everyone on it", () => {
    const [shown, ...others] = eventsTogether([event(PERSONAL_ID), event("Ada"), event("Bo")]);
    assert.equal(others.length, 0);
    assert.equal(shown.childId, "Ada");
    assert.deepEqual(shown.people.map(({ rowId }) => rowId), [
      `row-${PERSONAL_ID}`,
      "row-Ada",
      "row-Bo",
    ]);
  });

  test("it waits as long as anyone's does, and that one is opened", () => {
    const [shown] = eventsTogether([event("Ada"), event("Bo", { isPending: true })]);
    assert.equal(shown.isPending, true);
    assert.equal(shown.childId, "Bo");
  });

  test("one that was changed or declined has its own line", () => {
    assert.deepEqual(names([event("Ada"), event("Bo"), event("Cy", { startLabel: "14:00" })]), [
      "Ada, Bo",
      "Cy",
    ]);
    assert.deepEqual(names([event("Ada"), event("Bo", { isDeclined: true })]), ["Ada", "Bo"]);
  });

  test("events added apart, or twice for the same child, stay apart", () => {
    assert.deepEqual(names([event("Ada", { sentAt: null }), event("Bo", { sentAt: null })]), [
      "Ada",
      "Bo",
    ]);
    assert.deepEqual(names([event("Ada"), event("Ada")]), ["Ada", "Ada"]);
  });
});
