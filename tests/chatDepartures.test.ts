import assert from "node:assert/strict";
import { test } from "node:test";
import { placeDepartures, readDepartures, type Departure } from "../lib/chat/departures";

const left = (user_id: string, at: string): Departure => ({
  user_id,
  name: user_id,
  at,
  kind: "left",
});
const messages = [
  { id: "m1", created_at: "2026-12-01T10:00:00Z" },
  { id: "m2", created_at: "2026-12-03T10:00:00Z" },
];

test("tells a database without the column from a chat nobody has left", () => {
  assert.equal(readDepartures(undefined), null);
  assert.equal(readDepartures(null), null);
  assert.deepEqual(readDepartures([]), []);
});

test("reads departures oldest first and drops what is broken", () => {
  assert.deepEqual(
    readDepartures([
      { user_id: "b", name: " Kim ", at: "2026-12-02T10:00:00+00:00", kind: "removed" },
      { user_id: "a", name: null, at: "2026-12-01T10:00:00+00:00", kind: "left" },
      { user_id: "c", at: "not a date" },
      null,
    ]),
    [
      { user_id: "a", name: null, at: "2026-12-01T10:00:00+00:00", kind: "left" },
      { user_id: "b", name: "Kim", at: "2026-12-02T10:00:00+00:00", kind: "removed" },
    ],
  );
});

test("puts a departure between the messages around it, or last", () => {
  const between = left("a", "2026-12-02T10:00:00Z");
  const after = left("b", "2026-12-04T10:00:00Z");
  const { before, last } = placeDepartures(messages, [between, after], false);
  assert.deepEqual([...before], [["m2", [between]]]);
  assert.deepEqual(last, [after]);
});

test("a departure older than what is loaded waits for the older messages", () => {
  const early = left("a", "2026-11-01T10:00:00Z");
  assert.equal(placeDepartures(messages, [early], true).before.size, 0);
  assert.deepEqual([...placeDepartures(messages, [early], false).before], [["m1", [early]]]);
});

test("an empty chat still says who left", () => {
  const only = left("a", "2026-12-04T10:00:00Z");
  assert.deepEqual(placeDepartures([], [only], false).last, [only]);
});

test("somebody who has deleted their account has no name", () => {
  const [gone] = readDepartures([
    { user_id: "a", name: null, at: "2026-12-01T10:00:00Z", kind: "deleted" },
  ])!;
  assert.deepEqual([gone.kind, gone.name], ["deleted", null]);
  assert.equal(readDepartures([gone])![0].kind, "deleted");
});
