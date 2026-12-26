import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { shownName, shownNames } from "../lib/names";

const andy = { user_id: "1", first_name: "Andy ", last_name: "Tsai", display_name: "andytsai" };

describe("names", () => {
  test("the first name comes before the display name", () => {
    assert.equal(shownName(andy), "Andy");
  });

  test("without a first name it is the display name, then the address", () => {
    assert.equal(shownName({ first_name: " ", display_name: "daisyma" }), "daisyma");
    assert.equal(shownName({ email: "a@example.com" }), "a@example.com");
    assert.equal(shownName({}), "");
  });

  test("two with the same first name are told apart", () => {
    const other = { user_id: "2", first_name: "andy", display_name: "Andy Lund" };
    const third = { user_id: "3", first_name: "Kim", display_name: "kimmen" };
    assert.deepEqual(
      [...shownNames([andy, other, third])],
      [["1", "andytsai"], ["2", "Andy Lund"], ["3", "Kim"]],
    );
  });

  test("the same person twice is not two people", () => {
    assert.equal(shownNames([andy, andy]).get("1"), "Andy");
  });
});
