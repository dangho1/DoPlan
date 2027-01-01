import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getCustodySlots, OTHER_PREFIX } from "../lib/calendar/custodyDay";
import { draftRows } from "../lib/calendar/custodyMonth";
import { rollingToDrafts } from "../lib/calendar/custodyPlan";
import { everyOtherWeek } from "../lib/calendar/custodyRolling";
import { withJoinedParents } from "../lib/calendar/joinedParents";

const STAND_IN = `${OTHER_PREFIX}The other parent`;
const saved = draftRows(
  rollingToDrafts(everyOtherWeek("2026-12-28", "me", STAND_IN), ["me"], {}, null, "2026-12-28"),
  "kid",
);
const link = (user_id: string, role = "guardian", child_id = "kid") => ({ child_id, user_id, role });
const ownersIn = (links: ReturnType<typeof link>[]) =>
  getCustodySlots("kid", new Date(2027, 0, 4), withJoinedParents(saved, links), [])[0].owners;

describe("a schedule from before the other parent joined", () => {
  test("is theirs once they have", () => {
    assert.deepEqual(ownersIn([link("me"), link("andy")]), ["andy"]);
    assert.equal(withJoinedParents(saved, [link("me"), link("andy")])[0].filledInAlone, true);
  });

  test("stays as it is until then", () => {
    assert.deepEqual(ownersIn([link("me")]), [STAND_IN]);
    // The child itself, or the parent of another one, is not the other parent.
    assert.deepEqual(ownersIn([link("me"), link("kim", "child"), link("andy", "guardian", "x")]), [
      STAND_IN,
    ]);
    assert.deepEqual(ownersIn([link("me"), link("andy"), link("eva")]), [STAND_IN]);
  });
});
