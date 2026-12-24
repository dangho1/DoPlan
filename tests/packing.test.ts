import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { getCustodySlots } from "../lib/calendar/custodyDay";
import { describePacking, planPackingReminders, readPackingText } from "../lib/packing";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const handover = { kind: "custom" as const, time: "17:00", note: "" };
const schedulesFor = (childId: string, rule?: typeof handover) => [
  { child_id: childId, user_id: "me", days_of_week: ALL, week_pattern: "odd" as const, day_time_ranges: { handover: rule } },
  { child_id: childId, user_id: "erik", days_of_week: ALL, week_pattern: "even" as const },
];
// Saturday of an odd week: Erik takes over on Monday the 21st.
const now = new Date(2026, 11, 19, 12);
const plan = (
  patch: Partial<Parameters<typeof planPackingReminders>[0]> = {},
  schedules: Parameters<typeof getCustodySlots>[2] = [...schedulesFor("a", handover), ...schedulesFor("b", handover)],
) =>
  planPackingReminders({
    children: [
      { id: "a", items: ["book"], isMe: false },
      { id: "b", items: ["shoes"], isMe: false },
    ],
    userId: "me",
    now,
    daysAhead: 9,
    custodyOn: () => ({ schedules, overrides: [] }),
    ...patch,
  });

describe("the packing list", () => {
  test("is one thing per line or comma, each once", () => {
    assert.deepEqual(readPackingText(" Book\n\nshoes, book ,cap"), ["Book", "shoes", "cap"]);
    assert.equal(readPackingText(Array.from({ length: 80 }, (_, i) => `${i}`).join("\n")).length, 50);
  });

  test("names the children only when they bring different things", () => {
    const one = { name: "A", items: ["book", "cap"] };
    assert.equal(describePacking([one]), "book, cap");
    assert.equal(describePacking([one, { ...one, name: "B" }]), "book, cap");
    assert.equal(describePacking([one, { name: "B", items: [] }]), "A: book, cap");
    assert.equal(describePacking([{ name: "B", items: [] }]), null);
  });
});

describe("the reminder to pack", () => {
  test("comes at 18 the evening before, once for children who go together", () => {
    const reminders = plan();
    assert.equal(reminders.length, 1);
    const [{ day, at, minute, owners, childIds }] = reminders;
    assert.deepEqual([day, minute, owners, childIds], ["2026-12-21", 1020, ["erik"], ["a", "b"]]);
    assert.deepEqual(at, new Date(2026, 11, 20, 18));
  });

  test("goes to whoever has the child before", () => {
    assert.deepEqual(plan({ userId: "erik" }).map(({ day }) => day), ["2026-12-28"]);
    assert.deepEqual(plan({ userId: "anna" }), []);
  });

  test("reaches the child too, both ways", () => {
    const children = [{ id: "a", items: ["book"], isMe: true }];
    assert.deepEqual(
      plan({ children, userId: "kid" }).map(({ day }) => day),
      ["2026-12-21", "2026-12-28"],
    );
  });

  test("works without an agreed time, and not without a list", () => {
    const [reminder] = plan({}, schedulesFor("a"));
    assert.deepEqual([reminder.minute, reminder.rule], [null, null]);
    assert.deepEqual(plan({ children: [{ id: "a", items: [], isMe: false }] }), []);
  });

  test("is not planned for a time that has passed", () => {
    assert.deepEqual(plan({ now: new Date(2026, 11, 20, 19), daysAhead: 2 }), []);
  });

  test("somebody joining is not leaving me", () => {
    const joining = [
      { child_id: "a", user_id: "me", days_of_week: ALL },
      { child_id: "a", user_id: "erik", days_of_week: [0] },
    ];
    assert.deepEqual(plan({}, joining), []);
  });
});
