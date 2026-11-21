import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseIcs } from "../lib/icsImport";

const calendar = (body: string) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}\r\nEND:VCALENDAR`;

describe("parseIcs", () => {
  test("imports a single timed event", () => {
    const events = parseIcs(
      calendar(
        [
          "BEGIN:VEVENT",
          "SUMMARY:Football practice",
          "DTSTART:20261121T170000Z",
          "DTEND:20261121T190000Z",
          "LOCATION:Riverside pitch",
          "DESCRIPTION:Bring the blue kit",
          "END:VEVENT",
        ].join("\r\n"),
      ),
    );

    assert.equal(events.length, 1);
    assert.equal(events[0].name, "Football practice");
    assert.equal(events[0].location, "Riverside pitch");
    assert.equal(events[0].notes, "Bring the blue kit");
    assert.equal(events[0].start.toISOString(), "2026-11-21T17:00:00.000Z");
  });

  test("imports an all-day event", () => {
    const events = parseIcs(
      calendar(
        [
          "BEGIN:VEVENT",
          "SUMMARY:Christmas Eve",
          "DTSTART;VALUE=DATE:20261224",
          "DTEND;VALUE=DATE:20261225",
          "END:VEVENT",
        ].join("\r\n"),
      ),
    );

    assert.equal(events.length, 1);
    assert.equal(events[0].start.getHours(), 0);
    assert.equal(events[0].start.getDate(), 24);
  });

  test("expands a weekly BYDAY rule up to COUNT", () => {
    const events = parseIcs(
      calendar(
        [
          "BEGIN:VEVENT",
          "SUMMARY:Piano",
          "DTSTART:20261102T090000Z",
          "DTEND:20261102T100000Z",
          "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4",
          "END:VEVENT",
        ].join("\r\n"),
      ),
    );

    assert.equal(events.length, 4);
    for (const event of events) {
      assert.ok([1, 3].includes(event.start.getDay()));
    }
  });

  test("keeps the first occurrence when a rule is unsupported", () => {
    const events = parseIcs(
      calendar(
        [
          "BEGIN:VEVENT",
          "SUMMARY:Monthly meeting",
          "DTSTART:20261102T090000Z",
          "DTEND:20261102T100000Z",
          "RRULE:FREQ=MONTHLY;COUNT=6",
          "END:VEVENT",
        ].join("\r\n"),
      ),
    );

    assert.equal(events.length, 1);
  });

  test("returns nothing for a file without events", () => {
    assert.deepEqual(parseIcs("BEGIN:VCALENDAR\r\nEND:VCALENDAR"), []);
  });
});
