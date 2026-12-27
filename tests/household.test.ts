import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readHousehold, shownHousehold, startSteps, usesCustody } from "../lib/household";

describe("how the children live", () => {
  test("only what the app knows is read from the account", () => {
    assert.equal(readHousehold("together"), "together");
    assert.equal(readHousehold("divorced"), null);
    assert.equal(readHousehold(undefined), null);
  });

  test("custody is for those who live apart, and for who has not said", () => {
    assert.equal(usesCustody("apart"), true);
    assert.equal(usesCustody(null), true);
    assert.equal(usesCustody("none"), true);
    assert.equal(usesCustody("together"), false);
    assert.equal(usesCustody("alone"), false);
  });

  test("whoever has children is not shown as having none", () => {
    assert.equal(shownHousehold("none", true), "apart");
    assert.equal(shownHousehold(null, true), "apart");
    assert.equal(shownHousehold(null, false), "none");
    assert.equal(shownHousehold("alone", false), "alone");
  });

  test("the start guide asks about the schedule only when there is one", () => {
    assert.deepEqual(startSteps("apart"), ["children", "living", "parent"]);
    assert.deepEqual(startSteps("together"), ["children", "parent"]);
    assert.deepEqual(startSteps("alone"), ["children"]);
  });
});
