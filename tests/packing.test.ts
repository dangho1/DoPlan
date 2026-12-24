import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { getCustodySlots } from "../lib/calendar/custodyDay";
import {
  describePacking,
  itemsOn,
  listHandovers,
  planPackingReminders,
  readPackingText,
  withItemsOn,
} from "../lib/packing";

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
      { id: "a", itemsOn: () => ["book"], isMe: false },
      { id: "b", itemsOn: () => ["shoes"], isMe: false },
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
    assert.equal(
      describePacking([one, { name: "B", items: ["cap"] }], "\n"),
      "A: book, cap\nB: cap",
    );
  });
});

describe("things for one day only", () => {
  const child = { packing_list: ["Book"], packing_once: { "2026-12-21": ["skates", "book"] } };

  test("come after what always goes along, each once", () => {
    assert.deepEqual(itemsOn(child, "2026-12-21"), ["Book", "skates"]);
    assert.deepEqual(itemsOn(child, "2026-12-28"), ["Book"]);
    assert.deepEqual(itemsOn({}, "2026-12-28"), []);
  });

  test("other days are kept, and days that have been are not", () => {
    const once = { "2026-12-01": ["old"], "2026-12-28": ["cap"] };
    assert.deepEqual(withItemsOn(once, "2026-12-21", ["skates"], "2026-12-19"), {
      "2026-12-28": ["cap"],
      "2026-12-21": ["skates"],
    });
    assert.deepEqual(withItemsOn(once, "2026-12-28", [], "2026-12-19"), {});
  });

  test("remind about that day only", () => {
    const children = [
      { id: "a", itemsOn: (day: string) => (day === "2026-12-28" ? ["cap"] : []), isMe: true },
    ];
    assert.deepEqual(plan({ children }).map(({ day }) => day), ["2026-12-28"]);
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
    const children = [{ id: "a", itemsOn: () => ["book"], isMe: true }];
    assert.deepEqual(
      plan({ children, userId: "kid" }).map(({ day }) => day),
      ["2026-12-21", "2026-12-28"],
    );
  });

  test("works without an agreed time, and not without a list", () => {
    const [reminder] = plan({}, schedulesFor("a"));
    assert.deepEqual([reminder.minute, reminder.rule], [null, null]);
    assert.deepEqual(plan({ children: [{ id: "a", itemsOn: () => [], isMe: false }] }), []);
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

describe("all the coming handovers", () => {
  const list = (
    patch: Partial<Parameters<typeof listHandovers>[0]> = {},
    schedules: Parameters<typeof getCustodySlots>[2] = [
      ...schedulesFor("a", handover),
      ...schedulesFor("b", handover),
    ],
  ) =>
    listHandovers({
      children: [{ id: "a" }, { id: "b" }],
      now,
      daysAhead: 9,
      custodyOn: () => ({ schedules, overrides: [] }),
      ...patch,
    });
  const short = (rows: ReturnType<typeof listHandovers>) =>
    rows.map(({ day, minute, owners, childIds }) => [day, minute, owners.join(), childIds.join()]);

  test("come in order, both ways, with or without a list", () => {
    assert.deepEqual(short(list()), [
      ["2026-12-21", 1020, "erik", "a,b"],
      ["2026-12-28", 1020, "me", "a,b"],
    ]);
  });

  test("children who do not go at the same time have a row each", () => {
    assert.deepEqual(
      short(list({}, [...schedulesFor("a", handover), ...schedulesFor("b")])).slice(0, 2),
      [
        ["2026-12-21", null, "erik", "b"],
        ["2026-12-21", 1020, "erik", "a"],
      ],
    );
  });

  test("one earlier today is over, and one later is not", () => {
    const at = (hour: number) => short(list({ now: new Date(2026, 11, 21, hour), daysAhead: 0 }));
    assert.equal(at(12).length, 1);
    assert.equal(at(18).length, 0);
  });

  test("what was written for a day without a handover still shows", () => {
    const children = [
      { id: "a", packing_once: { "2026-12-01": ["old"], "2026-12-21": ["cap"], "2027-03-01": ["skis"] } },
    ];
    assert.deepEqual(short(list({ children })), [
      ["2026-12-21", 1020, "erik", "a"],
      ["2026-12-28", 1020, "me", "a"],
      ["2027-03-01", null, "", "a"],
    ]);
  });
});
