import assert from "node:assert/strict";
import { test } from "node:test";

import { fullReasonOf, FREE_GUARDIANS, PRO_GUARDIANS, whyFull } from "../lib/guardianLimit";

test("two parents without Pro, and a child's own account is not one", () => {
  assert.equal(whyFull(undefined, FREE_GUARDIANS), null);
  assert.equal(whyFull([{}, { isKid: true }], FREE_GUARDIANS), null);
  assert.equal(whyFull([{}, { isKid: false }], FREE_GUARDIANS), "child_needs_pro");
  // Joined while there was Pro.
  assert.equal(whyFull([{}, {}, {}, {}], FREE_GUARDIANS), "child_needs_pro");
});

test("four with Pro, and then it doesn't help to pay", () => {
  assert.equal(whyFull([{}, {}, {}], PRO_GUARDIANS), null);
  assert.equal(whyFull([{}, {}, {}, {}], PRO_GUARDIANS), "child_full");
});

test("only the limit is told as the limit", () => {
  assert.equal(fullReasonOf({ message: "child_full" }), "child_full");
  assert.equal(fullReasonOf(new Error("child_needs_pro")), "child_needs_pro");
  assert.equal(fullReasonOf(new Error("not_allowed")), null);
  assert.equal(fullReasonOf(null), null);
});
