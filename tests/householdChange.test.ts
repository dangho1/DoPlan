import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getHouseholdChanges } from "../lib/householdChange";

const AT = "2026-12-29T18:00:00Z";
const person = (userId: string, changes = {}) => ({
  userId,
  name: userId,
  isKid: false,
  householdAskedAt: null as string | null,
  householdAnswer: null as "yes" | "no" | null,
  ...changes,
});
const kids = [{ id: "a", name: "Dodo " }, { id: "b", name: "Morgan" }];
const asked = { householdAskedAt: AT };

describe("the other parent has changed to we live together", () => {
  test("one question for all the children", () => {
    const family = [person("me"), person("thai", asked)];
    const { toAnswer, mine } = getHouseholdChanges("me", kids, { a: family, b: family });
    assert.deepEqual(toAnswer.map((c) => [c.other.userId, ...c.children.map(({ name }) => name)]), [
      ["thai", "Dodo", "Morgan"],
    ]);
    assert.deepEqual(mine, []);
  });

  test("not once it is answered, but whoever asked sees the answer", () => {
    const family = { a: [person("me"), person("thai", { ...asked, householdAnswer: "no" })] };
    assert.deepEqual(getHouseholdChanges("me", kids, family).toAnswer, []);
    assert.equal(getHouseholdChanges("thai", kids, family).mine[0].answer, "no");
  });

  test("a child with an account does not count, and three parents are not asked", () => {
    const thai = person("thai", asked);
    const kid = person("kid", { isKid: true });
    assert.equal(getHouseholdChanges("me", kids, { a: [person("me"), thai, kid] }).toAnswer.length, 1);
    assert.equal(getHouseholdChanges("me", kids, { a: [person("me"), thai, person("x")] }).toAnswer.length, 0);
  });
});
