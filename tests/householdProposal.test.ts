import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { planToDrafts, rollingToDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek } from "../lib/calendar/custodyRolling";
import type { FamilyChild } from "../lib/familySchedule";
import { childrenToFill, childrenToShare, clashingHousehold, householdAfterYes, householdDrafts, householdProposalOf, invitesWithTalks, isAboutAll, isAlwaysMine, leaveDrafts, livingOtherwise, onlyOther, readHouseholdProposal, sharedSince, splitShared } from "../lib/householdProposal";

const days = (...owners: (string | null)[]) =>
  planToDrafts({ kind: "weekdays", owners: owners.length === 1 ? Array(7).fill(owners[0]) : owners }, ["me", "andy"]);
const shared = days("me", "me", "me", "andy", "andy", "andy", "andy");
const child = (changes: Partial<FamilyChild> & { isTheirs?: boolean; asksHousehold?: boolean } = {}) => ({
  id: "a",
  adults: ["me", "andy"],
  saved: shared,
  pending: null,
  isTheirs: false,
  asksHousehold: false,
  ...changes,
});

describe("asking the other parent about how the children live", () => {
  test("no days is together, every day with whoever asks is alone", () => {
    assert.equal(readHouseholdProposal(days(null), "me"), "together");
    assert.equal(readHouseholdProposal(days("me"), "me"), "alone");
    assert.equal(readHouseholdProposal(days("me"), "andy"), null);
    assert.equal(readHouseholdProposal(shared, "me"), null);
    assert.equal(householdProposalOf({ proposed_schedules: null, requested_by: "me" }), null);
  });

  test("letting go of a child is a question of its own, and changes nothing for the rest", () => {
    const drafts = leaveDrafts("andy", ["me", "andy"]);
    assert.equal(readHouseholdProposal(drafts, "andy"), "leave");
    assert.equal(readHouseholdProposal(JSON.parse(JSON.stringify(drafts)), "andy"), "leave");
    assert.equal(readHouseholdProposal(drafts, "me"), null);
    assert.equal(householdAfterYes("together", { drafts, requestedBy: "andy" }, [], [{ id: "a" }]), null);
    const waiting = { ...child({ pending: leaveDrafts("me", ["me", "andy"]) }), isMissing: false };
    assert.deepEqual(childrenToFill([waiting], "me"), [waiting]);
  });

  test("what is sent reads the same to the one who gets it", () => {
    for (const household of ["together", "alone"] as const) {
      const [{ drafts }] = householdDrafts(household, [child()], "me");
      assert.deepEqual(Object.keys(drafts), ["me", "andy"]);
      assert.equal(readHouseholdProposal(drafts, "me"), household);
    }
  });

  test("a yes to days to share goes against together and alone, and is said first", () => {
    assert.equal(clashingHousehold("together", shared, "andy"), "together");
    assert.equal(clashingHousehold("alone", shared, "andy"), "alone");
    assert.equal(clashingHousehold("apart", shared, "andy"), null);
    assert.equal(clashingHousehold(null, shared, "andy"), null);
    assert.equal(clashingHousehold("together", days(null), "andy"), null);
  });

  test("every other week counts as days to change", () => {
    const saved = rollingToDrafts(everyOtherWeek("2026-12-28", "me", "andy"), ["me", "andy"], {}, null, "2026-12-28");
    assert.equal(householdDrafts("alone", [child({ saved })], "me").length, 1);
  });

  test("nothing to ask when it is so, is asked, or there is nobody to ask", () => {
    const none = (changes: Parameters<typeof child>[0], household: "together" | "alone" = "alone") =>
      assert.equal(householdDrafts(household, [child(changes)], "me").length, 0);
    none({ saved: days("me") });
    none({ pending: days("me") });
    none({ saved: days(null) }, "together");
    none({ adults: ["me"] });
    none({ isTheirs: true, asksHousehold: true });
    assert.equal(householdDrafts("apart", [child()], "me").length, 0);
    // Another question replaces the first.
    assert.equal(householdDrafts("together", [child({ pending: days("me") })], "me").length, 1);
  });

  test("days the other parent has proposed are answered by it, so no child is left out", () => {
    const list = [child(), child({ id: "gustav", saved: days(null), isTheirs: true })];
    for (const isChange of [true, false])
      assert.deepEqual(householdDrafts("together", list, "me", isChange).map((item) => item.child.id), ["a", "gustav"]);
  });

  test("the other parent hears of a change also when there are no days", () => {
    const ask = (changes: Parameters<typeof child>[0]) =>
      householdDrafts("together", [child(changes)], "me", true).length;
    assert.equal(ask({ saved: days(null) }), 1);
    assert.equal(ask({ saved: days(null), pending: days(null) }), 0);
  });

  test("a yes to a schedule says how the children live for whoever gives it", () => {
    const kids = [child(), { ...child({ adults: ["me", "eva"] }), id: "b" }];
    const yes = (current: Parameters<typeof householdAfterYes>[0], drafts: ReturnType<typeof days>, all = kids) =>
      householdAfterYes(current, { drafts, requestedBy: "andy" }, all, [{ id: "a" }]);
    assert.equal(yes("together", shared), "apart");
    assert.equal(yes("alone", shared), "apart");
    assert.equal(yes("together", days("andy")), "apart");
    for (const current of ["apart", "none", null] as const) assert.equal(yes(current, shared), null);
    assert.equal(yes("apart", days(null), [kids[0]]), "together");
    assert.equal(yes("together", days(null), [kids[0]]), null);
    // Another child is still shared with somebody else.
    assert.equal(yes("apart", days(null)), null);
  });

  test("those who live together can have a child with days of its own", () => {
    const at = (minute: number) => ({ since: `2026-12-30T20:0${minute}:00Z` });
    const list = [{ id: "dodo" }, { id: "gustav" }, { id: "morgan" }];
    const guardians = { dodo: [at(1), at(2)], gustav: [at(0)], morgan: [at(0), at(8)] };
    assert.deepEqual(livingOtherwise(list, guardians), ["gustav", "morgan"]);
    assert.deepEqual(livingOtherwise([list[1]], guardians), []);
    const two = ["me", "andy"];
    const all = [{ id: "dodo", adults: two }, { id: "morgan", adults: two }];
    const yes = (current: "together" | "apart", drafts: ReturnType<typeof days>, id: string) =>
      householdAfterYes(current, { drafts, requestedBy: "andy" }, all, [{ id }], ["morgan"]);
    assert.equal(yes("together", shared, "morgan"), null);
    assert.equal(yes("together", shared, "dodo"), "apart");
    assert.equal(yes("apart", days(null), "dodo"), "together");
  });

  test("a child who is always with the only parent has no days to show", () => {
    const row = { days_of_week: [0, 1, 2, 3, 4, 5, 6], week_pattern: "all", day_time_ranges: {} };
    assert.equal(isAlwaysMine(row, 1), true);
    assert.equal(isAlwaysMine(row, 2), false);
    assert.equal(isAlwaysMine({ ...row, week_pattern: "odd" }, 1), false);
    assert.equal(isAlwaysMine({ ...row, days_of_week: [0, 1] }, 1), false);
    assert.equal(isAlwaysMine({ ...row, day_time_ranges: { rolling: {} } }, 1), false);
  });

  test("a child nobody shares is there to choose too, after changing to living apart", () => {
    const list = [
      { ...child({ pending: days("me"), saved: days(null) }), isMissing: false },
      { ...child({ adults: ["me"] }), id: "b", isMissing: true },
    ];
    const [first, ...rest] = childrenToFill(list, "me");
    assert.deepEqual([first.id, first.pending, first.isMissing, rest.map(({ id }) => id)], ["a", null, true, ["b"]]);
    assert.deepEqual(childrenToFill([list[1]], "me").map(({ id }) => id), ["b"]);
  });

  test("only children nobody else has are offered to the one I live with, and once", () => {
    const list = [child(), child({ id: "gustav", adults: ["me"] }), child({ id: "lisa", adults: ["me", "sam"] })];
    const ids = (invites: { child_id: string; invited_user_id: string }[]) =>
      childrenToShare(list, "andy", invites).map(({ id }) => id);
    assert.deepEqual(ids([]), ["gustav"]);
    assert.deepEqual(ids([{ child_id: "gustav", invited_user_id: "sam" }]), ["gustav"]);
    assert.deepEqual(ids([{ child_id: "gustav", invited_user_id: "andy" }]), []);
  });

  test("children shared later are not part of it unless they are chosen", () => {
    const at = (id: string, time: string) => ({
      child: { id, sharedAt: sharedSince([{ since: `2026-12-30T${time}Z` }, { since: "2026-12-30T08:00:00Z" }]) },
    });
    const split = (...items: { child: { id: string; sharedAt: number | null } }[]) => {
      const { first, later } = splitShared(items);
      return [first, later].map((some) => some.map((item) => item.child.id).join());
    };
    assert.deepEqual(split(at("gustav", "10:05:00"), at("dodo", "10:00:00")), ["dodo", "gustav"]);
    // Connected at the same time, one after the other.
    assert.deepEqual(split(at("a", "10:00:00"), at("b", "10:00:03")), ["a,b", ""]);
    const mine = (id: string) => ({ child: { id, sharedAt: null } });
    assert.deepEqual(split(mine("gustav"), at("dodo", "10:00:00")), ["dodo", "gustav"]);
    assert.deepEqual(split(mine("a"), mine("b")), ["a,b", ""]);
    assert.deepEqual(split(), ["", ""]);
    assert.equal(sharedSince([{ since: "2026-12-30T08:00:00Z" }]), null);
  });

  test("an invite from whoever says we live together is one question with it", () => {
    const talk = (proposal: ReturnType<typeof days>) => ({ key: "k", other: { userId: "andy" }, proposal, requestIds: ["r"] });
    const morgan = { invited_by: "andy" };
    const others = [{ invited_by: "sam" }, { invited_by: "andy", asKid: true }];
    assert.deepEqual(invitesWithTalks([talk(days(null))], [morgan, ...others]), { joined: { k: [morgan] }, alone: others });
    assert.deepEqual(invitesWithTalks([talk(shared)], [morgan]), { joined: {}, alone: [morgan] });
  });

  test("who I live with is only known when I share children with one other", () => {
    const mine = child({ id: "gustav", adults: ["me"] });
    assert.equal(onlyOther([child(), mine], "me"), "andy");
    assert.equal(onlyOther([mine], "me"), null);
    assert.equal(onlyOther([child(), child({ adults: ["me", "sam"] })], "me"), null);
  });

  test("a yes only changes the account when no other shared child is left", () => {
    const other = { id: "b", adults: ["me", "daisy"] };
    assert.equal(isAboutAll([child(), { id: "c", adults: ["me"] }], [{ id: "a" }]), true);
    assert.equal(isAboutAll([child(), other], [{ id: "a" }]), false);
  });
});
