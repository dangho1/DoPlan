import assert from "node:assert/strict";
import { test } from "node:test";
import { firstOfDays } from "../lib/chat/days";

const at = (id: string, ...when: [number, number, number, number, number]) => ({
  id,
  created_at: new Date(...when).toISOString(),
});

test("only the first message of each day begins it", () => {
  const days = firstOfDays([
    at("a", 2026, 11, 28, 9, 0),
    at("b", 2026, 11, 28, 23, 59),
    at("c", 2026, 11, 29, 0, 1),
    at("d", 2027, 0, 5, 12, 0),
  ]);
  assert.deepEqual([...days], [["a", "2026-12-28"], ["c", "2026-12-29"], ["d", "2027-01-05"]]);
});

test("a message without a time does not begin a day", () => {
  const days = firstOfDays([
    at("a", 2026, 11, 28, 9, 0),
    { id: "b", created_at: null },
    at("c", 2026, 11, 28, 10, 0),
  ]);
  assert.deepEqual([...days.keys()], ["a"]);
});
