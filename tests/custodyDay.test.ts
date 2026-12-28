import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  describeCustodyDay,
  getAskedOwners,
  getCurrentHolders,
  getCustodySlots,
  getGivers,
  getHandoverRule,
  NO_ONE_ID,
  OTHER_PREFIX,
} from "../lib/calendar/custodyDay";
import type { CustodyOverride } from "../lib/calendar/types";

const ALL = [0, 1, 2, 3, 4, 5, 6];
const FRIDAY = new Date(2026, 11, 18);
const SATURDAY = new Date(2026, 11, 19);
const SUNDAY = new Date(2026, 11, 20); // ISO week 51, odd
const MONDAY = new Date(2026, 11, 21); // ISO week 52, even

const override = (patch: Partial<CustodyOverride>): CustodyOverride => ({
  id: "o",
  child_id: "c",
  date: "2026-12-18",
  assigned_user_id: "erik",
  assigned_label: null,
  start_time: null,
  end_time: null,
  note: null,
  ...patch,
});

const alternating = [
  { child_id: "c", user_id: "me", days_of_week: ALL, week_pattern: "odd" as const },
  { child_id: "c", user_id: "erik", days_of_week: ALL, week_pattern: "even" as const },
];

describe("getAskedOwners", () => {
  const ask = { child_id: "c", is_removal: false, assigned_user_id: null, assigned_label: null };

  test("whoever is asked for, also when it is nobody or somebody else", () => {
    assert.deepEqual(getAskedOwners({ ...ask, assigned_user_id: "me" }, MONDAY, alternating), ["me"]);
    assert.deepEqual(getAskedOwners(ask, MONDAY, alternating), [NO_ONE_ID]);
    assert.deepEqual(getAskedOwners({ ...ask, assigned_label: "Mormor" }, MONDAY, alternating), [
      `${OTHER_PREFIX}Mormor`,
    ]);
  });

  test("taking a change away gives the day back to the schedule", () => {
    assert.deepEqual(getAskedOwners({ ...ask, is_removal: true }, MONDAY, alternating), ["erik"]);
    assert.deepEqual(getAskedOwners({ ...ask, is_removal: true }, MONDAY, []), [NO_ONE_ID]);
  });
});

describe("getCustodySlots", () => {
  test("00:00–23:59 from the form is the whole day", () => {
    const schedules = [
      { child_id: "c", user_id: "me", days_of_week: [4], day_time_ranges: { 4: { start: "00:00", end: "23:59" } } },
    ];
    assert.deepEqual(getCustodySlots("c", FRIDAY, schedules, []), [
      { start: 0, end: 1440, owners: ["me"] },
    ]);
  });

  test("ignores other children and days without a schedule", () => {
    assert.deepEqual(getCustodySlots("other", FRIDAY, alternating, []), []);
    assert.deepEqual(
      getCustodySlots("c", SATURDAY, [{ child_id: "c", user_id: "me", days_of_week: [4] }], []),
      [],
    );
  });

  test("two guardians scheduled at the same time share the slot", () => {
    const schedules = [
      { child_id: "c", user_id: "me", days_of_week: ALL },
      { child_id: "c", user_id: "erik", days_of_week: ALL },
    ];
    assert.deepEqual(getCustodySlots("c", FRIDAY, schedules, []), [
      { start: 0, end: 1440, owners: ["erik", "me"] },
    ]);
  });

  test("a timed override only takes over its own hours", () => {
    assert.deepEqual(
      getCustodySlots("c", FRIDAY, alternating, [override({ start_time: "17:00", end_time: "20:00" })]),
      [
        { start: 0, end: 1020, owners: ["me"] },
        { start: 1020, end: 1200, owners: ["erik"] },
        { start: 1200, end: 1440, owners: ["me"] },
      ],
    );
  });

  test("overrides to somebody outside the app, or no one", () => {
    const owners = (patch: Partial<CustodyOverride>) =>
      getCustodySlots("c", FRIDAY, alternating, [override({ assigned_user_id: null, ...patch })])[0].owners;
    assert.deepEqual(owners({ assigned_label: "Aunt Lisa" }), [`${OTHER_PREFIX}Aunt Lisa`]);
    assert.deepEqual(owners({}), [NO_ONE_ID]);
  });
});

describe("describeCustodyDay", () => {
  const day = (date: Date, previous: Date, overrides: CustodyOverride[] = []) =>
    describeCustodyDay(
      getCustodySlots("c", date, alternating, overrides),
      getCustodySlots("c", previous, alternating, overrides),
    );

  test("an ordinary day has no times and no handover", () => {
    assert.deepEqual(day(SUNDAY, SATURDAY), {
      owners: ["me"],
      from: null,
      until: null,
      changedOvernight: false,
      handovers: [],
    });
  });

  test("week change at midnight is an overnight handover", () => {
    const result = day(MONDAY, SUNDAY);
    assert.deepEqual(result?.owners, ["erik"]);
    assert.equal(result?.changedOvernight, true);
    assert.deepEqual(result?.handovers, []);
  });

  test("a handover during the day has a time", () => {
    const result = day(FRIDAY, new Date(2026, 11, 17), [
      override({ start_time: "17:00", end_time: "20:00" }),
    ]);
    assert.equal(result?.until, 1020);
    assert.deepEqual(result?.handovers, [
      { minute: 1020, owners: ["erik"] },
      { minute: 1200, owners: ["me"] },
    ]);
  });

  test("a gap nobody covers is not a handover when the same person continues", () => {
    const result = describeCustodyDay(
      [
        { start: 0, end: 480, owners: ["me"] },
        { start: 900, end: 1440, owners: ["me"] },
      ],
      [],
    );
    assert.deepEqual(result?.handovers, []);
  });

  test("one of two guardians dropping out is not a handover", () => {
    const result = describeCustodyDay(
      [{ start: 0, end: 1440, owners: ["erik"] }],
      [{ start: 0, end: 1440, owners: ["erik", "me"] }],
    );
    assert.equal(result?.changedOvernight, false);
  });

  test("nobody scheduled", () => {
    assert.equal(describeCustodyDay([], [{ start: 0, end: 1440, owners: ["me"] }]), null);
  });
});

describe("an agreed handover", () => {
  const agreed = (kind: "custom" | "schoolEnd", time = "17:00") =>
    alternating.map((schedule) => ({
      ...schedule,
      day_time_ranges: { handover: { kind, time, note: "" } },
    }));

  test("splits the day the child changes hands, and no other day", () => {
    assert.deepEqual(getCustodySlots("c", MONDAY, agreed("custom"), []), [
      { start: 0, end: 1020, owners: ["me"] },
      { start: 1020, end: 1440, owners: ["erik"] },
    ]);
    assert.deepEqual(getCustodySlots("c", SUNDAY, agreed("custom"), []), [
      { start: 0, end: 1440, owners: ["me"] },
    ]);
  });

  test("without a clock time the day stays whole", () => {
    assert.deepEqual(getCustodySlots("c", MONDAY, agreed("schoolEnd"), []), [
      { start: 0, end: 1440, owners: ["erik"] },
    ]);
    assert.equal(getHandoverRule("c", MONDAY, agreed("schoolEnd"), [])?.kind, "schoolEnd");
    assert.equal(getHandoverRule("c", SUNDAY, agreed("schoolEnd"), []), null);
    assert.equal(getHandoverRule("c", MONDAY, alternating, []), null);
  });

  test("does not decide for a day that was changed", () => {
    const sunday = override({ date: "2026-12-20", assigned_user_id: "anna" });
    assert.equal(getHandoverRule("c", MONDAY, agreed("custom"), [sunday]), null);
    const monday = override({ date: "2026-12-21", assigned_user_id: "me" });
    assert.deepEqual(getCustodySlots("c", MONDAY, agreed("custom"), [monday]), [
      { start: 0, end: 1440, owners: ["me"] },
    ]);
  });

  test("someone who joins takes over at that time", () => {
    const both = [
      { child_id: "c", user_id: "me", days_of_week: ALL, day_time_ranges: agreed("custom")[0].day_time_ranges },
      { child_id: "c", user_id: "erik", days_of_week: [0] },
    ];
    assert.deepEqual(getCustodySlots("c", MONDAY, both, []), [
      { start: 0, end: 1020, owners: ["me"] },
      { start: 1020, end: 1440, owners: ["erik", "me"] },
    ]);
  });
});

describe("who has the child before a change", () => {
  const holders = (dates: Date[], overrides: CustodyOverride[] = [], schedules: Parameters<typeof getCurrentHolders>[2] = alternating) =>
    getCurrentHolders("c", dates, schedules, overrides);

  test("one person all of the time", () => {
    assert.deepEqual(holders([FRIDAY, SATURDAY]), { holders: ["me"], sole: "me" });
    assert.deepEqual(holders([MONDAY]), { holders: ["erik"], sole: "erik" });
  });

  test("nobody is the only one when it changes, overlaps or is part of the day", () => {
    assert.deepEqual(holders([SUNDAY, MONDAY]), { holders: ["me", "erik"], sole: null });
    const both = alternating.map((schedule) => ({ ...schedule, week_pattern: "all" as const }));
    assert.equal(holders([FRIDAY], [], both).sole, null);
    const evening = [
      { child_id: "c", user_id: "me", days_of_week: ALL, day_time_ranges: { 4: { start: "17:00", end: "23:59" } } },
    ];
    assert.deepEqual(holders([FRIDAY], [], evening), { holders: ["me"], sole: null });
  });

  test("an approved change counts, and an empty schedule has nobody", () => {
    assert.equal(holders([FRIDAY], [override({})]).sole, "erik");
    assert.deepEqual(holders([FRIDAY], [], []), { holders: [], sole: null });
  });
});

describe("getGivers", () => {
  const held = (...holders: string[]) => ({ holders, sole: null });

  test("names whoever has the children, not the one who takes over", () => {
    assert.deepEqual(getGivers([held("a"), held("a", "b")], "b"), ["a"]);
    assert.deepEqual(getGivers([held("a"), held("c")], "b"), ["a", "c"]);
  });

  test("somebody is always named", () => {
    assert.deepEqual(getGivers([held("b")], "b"), ["b"]);
    assert.deepEqual(getGivers([held()], "b"), [NO_ONE_ID]);
  });
});
