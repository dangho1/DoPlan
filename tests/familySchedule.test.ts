import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getDraftsRolling, planToDrafts, rollingToDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek } from "../lib/calendar/custodyRolling";
import { DEFAULT_HANDOVER } from "../lib/calendar/handover";
import {
  chosenNow,
  draftsFor,
  everyDayWithMe,
  familyPeople,
  forForm,
  haveSameSchedule,
  isNewFor,
  type FamilyChild,
} from "../lib/familySchedule";
import { otherParentId } from "../lib/startGuide";

const TODAY = "2026-12-28";
const LATER = "2027-01-04";
const STAND_IN = otherParentId("Den andra föräldern");
const child = (id: string, others: string[], changes: Partial<FamilyChild> = {}): FamilyChild => ({
  id,
  adults: ["me", ...others],
  saved: {},
  pending: null,
  ...changes,
});
const weeks = (first: string, second: string, start = LATER) => ({
  drafts: {},
  rolling: everyOtherWeek(start, first, second),
  handover: DEFAULT_HANDOVER,
});
const weekdays = (owners: string[]) => ({
  drafts: planToDrafts({ kind: "weekdays", owners }, [...new Set(owners)]),
  rolling: null,
  handover: DEFAULT_HANDOVER,
});
const turnsIn = (drafts: ReturnType<typeof draftsFor>) =>
  getDraftsRolling(drafts ?? {})?.turns.map((turn) => turn.guardianId);

describe("having the children on my own", () => {
  const ask = (one: FamilyChild, isTheirs = false) => everyDayWithMe([{ ...one, isTheirs }], "me");
  const all = (id: string) => planToDrafts({ kind: "weekdays", owners: Array(7).fill(id) }, ["me", "andy"]);

  test("every day with me, and none with the other parent", () => {
    const saved = draftsFor(weeks("me", "andy"), child("a", ["andy"]), "me", STAND_IN, TODAY)!;
    const [item] = ask(child("a", ["andy"], { saved }));
    assert.deepEqual(item.drafts.me.days, [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(item.drafts.andy.days, []);
    assert.equal(getDraftsRolling(item.drafts), null);
    assert.equal(ask(child("a", ["andy"], { saved: all("andy") })).length, 1);
  });

  test("nothing to ask when it is so already, or when there is nobody to ask", () => {
    assert.equal(ask(child("a", ["andy"], { saved: all("me") })).length, 0);
    assert.equal(ask(child("a", ["andy"], { saved: all("andy"), pending: all("me") })).length, 0);
    assert.equal(ask(child("a", [])).length, 0);
    assert.equal(ask(child("a", ["andy"]), true).length, 0);
  });
});

describe("one schedule for several children", () => {
  test("the other parent has a name when it is the same one", () => {
    assert.deepEqual(familyPeople([child("a", ["andy"]), child("b", [])], "me", STAND_IN), ["me", "andy"]);
    assert.deepEqual(familyPeople([child("a", ["andy"]), child("b", ["daisy"])], "me", STAND_IN), ["me", STAND_IN]);
    assert.deepEqual(familyPeople([child("a", ["andy", "daisy"]), child("b", ["andy"])], "me", STAND_IN), ["me", "andy", "daisy"]);
  });

  test("each child gets it with its own parents", () => {
    const chosen = weeks("me", STAND_IN);
    assert.deepEqual(turnsIn(draftsFor(chosen, child("a", ["andy"]), "me", STAND_IN, TODAY)), ["me", "andy"]);
    assert.deepEqual(turnsIn(draftsFor(chosen, child("b", ["daisy"]), "me", STAND_IN, TODAY)), ["me", "daisy"]);
    const alone = draftsFor(weeks("me", "andy"), child("c", []), "me", STAND_IN, TODAY);
    assert.deepEqual(Object.keys(alone ?? {}), ["me"]);
    assert.deepEqual(turnsIn(alone), ["me", STAND_IN]);
  });

  test("certain days: everyone in a proposal, only mine while I am alone", () => {
    const chosen = weekdays(["me", "me", "me", "andy", "andy", "andy", "andy"]);
    const shared = draftsFor(chosen, child("a", ["andy"]), "me", STAND_IN, TODAY)!;
    assert.deepEqual(shared.me.days, [0, 1, 2]);
    assert.deepEqual(shared.andy.days, [3, 4, 5, 6]);
    const alone = draftsFor(chosen, child("b", []), "me", STAND_IN, TODAY)!;
    assert.deepEqual(Object.keys(alone), ["me"]);
    assert.deepEqual(alone.me.days, [0, 1, 2]);
    // Somebody left without days is told so.
    const mine = draftsFor(weekdays(Array(7).fill("me")), child("a", ["andy"]), "me", STAND_IN, TODAY)!;
    assert.deepEqual(mine.andy.days, []);
  });

  test("not for a child somebody in it is no parent of", () => {
    const chosen = weeks("andy", "daisy");
    assert.equal(draftsFor(chosen, child("a", ["andy"]), "me", STAND_IN, TODAY), null);
    assert.equal(draftsFor(chosen, child("b", []), "me", STAND_IN, TODAY), null);
    assert.ok(draftsFor(chosen, child("c", ["andy", "daisy"]), "me", STAND_IN, TODAY));
    assert.equal(draftsFor(weeks("me", "eva"), child("c", ["andy", "daisy"]), "me", STAND_IN, TODAY), null);
  });

  test("nothing chosen is nothing to save", () => {
    assert.equal(draftsFor(chosenNow(child("a", ["andy"])), child("a", ["andy"]), "me", STAND_IN, TODAY), null);
  });

  test("only what differs is sent, and my own proposal counts as sent", () => {
    const plan = weeks("me", "andy");
    const a = child("a", ["andy"]);
    const sent = draftsFor(plan, a, "me", STAND_IN, TODAY)!;
    assert.equal(isNewFor(sent, a, "me", STAND_IN, TODAY), true);
    assert.equal(isNewFor(sent, { ...a, pending: sent }, "me", STAND_IN, TODAY), false);
    assert.equal(isNewFor(sent, { ...a, saved: sent }, "me", STAND_IN, TODAY), false);
  });

  test("knows when they have the same one, whoever the other parent is", () => {
    const plan = weeks("me", STAND_IN);
    const withPlan = (item: FamilyChild, chosen = plan) => ({
      ...item,
      saved: draftsFor(chosen, item, "me", STAND_IN, TODAY)!,
    });
    const a = withPlan(child("a", ["andy"]));
    const b = withPlan(child("b", []));
    assert.equal(haveSameSchedule([a, b], "me", STAND_IN, TODAY), true);
    assert.equal(haveSameSchedule([a, withPlan(child("b", []), weeks(STAND_IN, "me"))], "me", STAND_IN, TODAY), false);
    assert.equal(haveSameSchedule([a, child("b", [])], "me", STAND_IN, TODAY), false);
    assert.equal(haveSameSchedule([child("a", ["andy"]), child("b", [])], "me", STAND_IN, TODAY), true);
    const [, other] = familyPeople([a, b], "me", STAND_IN);
    assert.deepEqual(
      forForm(chosenNow(b), b, "me", ["me", other]).rolling?.turns.map((turn) => turn.guardianId),
      ["me", "andy"],
    );
  });

  test("what applied before is kept until the new one starts", () => {
    const saved = rollingToDrafts(everyOtherWeek("2026-12-07", "me", "andy"), ["me", "andy"], {}, null, "2026-12-07");
    const next = draftsFor(weeks("andy", "me"), child("a", ["andy"], { saved }), "me", STAND_IN, TODAY)!;
    assert.deepEqual(
      getDraftsRolling(next)?.previous?.turns.map((turn) => turn.guardianId),
      ["me", "andy"],
    );
  });
});
