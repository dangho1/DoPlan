import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getEventOnDay, getEventRange } from "../lib/calendar/eventDays";
import { PERSONAL_ID } from "../lib/calendar/personal";
import { fromPhoneEvent, suggestedCalendarIds } from "../lib/calendar/phoneCalendar";

describe("events from the phone's calendar", () => {
  test("become your own activities", () => {
    const event = fromPhoneEvent(
      { id: "a:1", title: " Dentist ", startDate: new Date(2026, 11, 23, 9), endDate: new Date(2026, 11, 23, 10) },
      "Event",
      false,
    );
    assert.equal(event?.child_id, PERSONAL_ID);
    assert.equal(event?.activity_name, "Dentist");
    assert.equal(event?.phone_event_id, "a:1");
    assert.deepEqual(getEventOnDay(event!, new Date(2026, 11, 23)), { start: "09:00", end: "10:00" });
  });

  test("a repeating one gets its own id each time, and a name when it has none", () => {
    const on = (day: number) =>
      fromPhoneEvent(
        { id: "a", startDate: new Date(2026, 11, day, 9), endDate: new Date(2026, 11, day, 10) },
        "Event",
        false,
      );
    assert.notEqual(on(1)?.id, on(8)?.id);
    assert.equal(on(1)?.activity_name, "Event");
  });

  test("Android's whole days stay on the right days", () => {
    const event = fromPhoneEvent(
      { id: "a", allDay: true, startDate: "2026-12-24T00:00:00.000Z", endDate: "2026-12-26T00:00:00.000Z" },
      "Event",
      true,
    );
    assert.deepEqual(getEventRange(event!), { from: "2026-12-24", to: "2026-12-25" });
    assert.deepEqual(getEventOnDay(event!, new Date(2026, 11, 25)), { start: "00:00", end: "23:59" });
  });

  test("an event without real dates is skipped", () => {
    assert.equal(fromPhoneEvent({ id: "a", startDate: "x", endDate: "y" }, "Event", false), null);
  });
});

test("birthdays and holidays are not suggested", () => {
  assert.deepEqual(
    suggestedCalendarIds([
      { id: "work", type: "caldav", allowsModifications: true },
      { id: "days", type: "birthdays", allowsModifications: false },
      { id: "holidays", type: "subscribed", allowsModifications: true },
      { id: "readonly", type: "caldav", allowsModifications: false },
    ]),
    ["work"],
  );
});
