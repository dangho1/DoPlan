import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  choiceOf,
  listHandingOver,
  listReceived,
  ownItemsBefore,
  readOwnItem,
  type HandoverNote,
} from "../lib/handoverNotes";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const rule = { kind: "custom" as const, time: "17:00", note: "" };
const schedulesFor = (childId: string) => [
  { child_id: childId, user_id: "me", days_of_week: ALL, week_pattern: "odd" as const, day_time_ranges: { handover: rule } },
  { child_id: childId, user_id: "erik", days_of_week: ALL, week_pattern: "even" as const },
];
const list = (patch: Partial<Parameters<typeof listHandingOver>[0]> = {}) =>
  listHandingOver({
    childIds: ["a", "b"],
    userId: "me",
    // Monday of an even week: Erik takes over.
    date: new Date(2026, 11, 21, 20),
    custody: { schedules: [...schedulesFor("a"), ...schedulesFor("b")], overrides: [] },
    isInApp: () => true,
    ...patch,
  });
const note = (patch: Partial<HandoverNote>): HandoverNote => ({
  id: "1", child_id: "a", day: "2026-12-21", from_user: "erik", to_users: ["me"], items: [],
  note: null, sent_at: "2026-12-21T16:00:00Z", seen_by: null, seen_at: null, ...patch,
});

describe("handing over", () => {
  test("children who go together are one, also after the time", () => {
    assert.deepEqual(list(), [{ minute: 17 * 60, rule: null, to: ["erik"], childIds: ["a", "b"] }]);
  });
  test("whoever takes over hands nothing over", () => {
    assert.deepEqual(list({ userId: "erik" }), []);
  });
  test("nothing on a day without a change", () => {
    assert.deepEqual(list({ date: new Date(2026, 11, 22) }), []);
  });
  test("nothing to somebody who is not in the app", () => {
    assert.deepEqual(list({ isInApp: () => false }), []);
  });
});

describe("handover notes", () => {
  test("today's stay, yesterday's until they are seen", () => {
    const notes = [
      note({ id: "today seen", seen_at: "x" }),
      note({ id: "yesterday", day: "2026-12-20", sent_at: "2026-12-20T16:00:00Z" }),
      note({ id: "yesterday seen", day: "2026-12-20", seen_at: "x" }),
      note({ id: "old", day: "2026-12-10" }),
      note({ id: "to another", to_users: ["erik"] }),
    ];
    assert.deepEqual(
      listReceived(notes, "me", "2026-12-21", "2026-12-20").map(({ id }) => id),
      ["yesterday", "today seen"],
    );
  });
  test("own words come back as buttons, each once", () => {
    const notes = [
      note({ from_user: "me", items: ["#ate", "Inhaler"] }),
      note({ from_user: "me", day: "2026-12-14", items: ["Inhaler", "Book"] }),
      note({ items: ["Theirs"] }),
      note({ from_user: "me", child_id: "b", items: ["Another child"] }),
    ];
    assert.deepEqual(ownItemsBefore(notes, "a", "me"), ["Inhaler", "Book"]);
  });
  test("own words are never taken for a button", () => {
    assert.equal(readOwnItem("  #medicine  "), "medicine");
    assert.equal(choiceOf("medicine"), null);
    assert.equal(choiceOf("#medicine"), "medicine");
    assert.equal(readOwnItem("x".repeat(99)).length, 40);
  });
});
