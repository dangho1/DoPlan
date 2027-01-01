import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getScheduleOffer, readDeclined, withoutSchedule } from "../lib/scheduleOffer";

const person = (userId: string, changes = {}) => ({
  userId,
  name: userId,
  isKid: false,
  withoutSchedule: false,
  ...changes,
});
const row = (child_id: string, user_id: string, days: number[] = [1, 2]) => ({
  child_id,
  user_id,
  days_of_week: days,
  day_time_ranges: null,
  week_pattern: null,
});
const base = {
  userId: "me",
  children: [{ id: "a", name: "Dodo " }, { id: "b", name: "Morgan" }],
  guardians: { a: [person("me"), person("andy")], b: [person("me"), person("andy")] },
  schedules: [],
  proposals: [],
  declined: [],
};
const names = (offer: ReturnType<typeof getScheduleOffer>) =>
  offer && [offer.other.userId, ...offer.children.map(({ name }) => name)];

describe("the other parent uses a schedule and I do not", () => {
  test("nothing to ask without a schedule", () => {
    assert.equal(getScheduleOffer(base), null);
    assert.equal(getScheduleOffer({ ...base, schedules: [row("a", "andy", [])] }), null);
  });

  test("what they filled in or proposed is asked about once for all children", () => {
    const offer = getScheduleOffer({
      ...base,
      schedules: [row("a", "andy")],
      proposals: [{ child_id: "b", requested_by: "andy", proposed_schedules: null }],
    });
    assert.deepEqual(names(offer), ["andy", "Dodo", "Morgan"]);
  });

  test("not while I wait for their answer, or they ask how the children live", () => {
    const schedules = [row("a", "andy"), row("b", "andy")];
    const none = { andy: { days: [], dayTimeRanges: {}, weekPattern: "all" } };
    const proposals = [
      { child_id: "a", requested_by: "me", proposed_schedules: null },
      { child_id: "b", requested_by: "andy", proposed_schedules: none },
    ];
    assert.equal(getScheduleOffer({ ...base, schedules, proposals }), null);
  });

  test("nor when they have stopped using it too", () => {
    const guardians = { a: [person("me"), person("andy", { withoutSchedule: true })] };
    assert.equal(getScheduleOffer({ ...base, guardians, schedules: [row("a", "andy")] }), null);
  });

  test("not about my own, or about what I have said no to", () => {
    assert.equal(
      getScheduleOffer({ ...base, schedules: [row("a", "me")], proposals: [{ child_id: "b", requested_by: "me", proposed_schedules: null }] }),
      null,
    );
    const schedules = [row("a", "andy"), row("b", "andy")];
    assert.deepEqual(names(getScheduleOffer({ ...base, schedules, declined: ["a"] })), ["andy", "Morgan"]);
    assert.equal(getScheduleOffer({ ...base, schedules, declined: ["a", "b"] }), null);
  });

  test("one parent at a time", () => {
    const guardians = { a: [person("me"), person("andy")], b: [person("me"), person("daisy")] };
    const schedules = [row("a", "andy"), row("b", "daisy")];
    assert.deepEqual(names(getScheduleOffer({ ...base, guardians, schedules })), ["andy", "Dodo"]);
    assert.deepEqual(names(getScheduleOffer({ ...base, guardians, schedules, declined: ["a"] })), ["daisy", "Morgan"]);
  });

  test("a child with an account is not asked and does not count", () => {
    const schedules = [row("a", "andy")];
    const guardians = { a: [person("me", { isKid: true }), person("andy")] };
    assert.equal(getScheduleOffer({ ...base, guardians, schedules }), null);
  });
});

describe("who has said no", () => {
  test("only when nobody else uses it", () => {
    const no = { withoutSchedule: true };
    assert.deepEqual(withoutSchedule([person("me"), person("andy", no)], "me").map((p) => p.userId), ["andy"]);
    assert.deepEqual(withoutSchedule([person("me"), person("andy", no), person("daisy")], "me"), []);
    assert.deepEqual(withoutSchedule([person("me"), person("kid", { ...no, isKid: true })], "me"), []);
    assert.deepEqual(withoutSchedule(undefined, "me"), []);
  });

  test("what the account remembers", () => {
    assert.deepEqual(readDeclined(["a", 1, null]), ["a"]);
    assert.deepEqual(readDeclined(undefined), []);
  });
});
