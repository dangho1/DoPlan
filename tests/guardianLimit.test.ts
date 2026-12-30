import assert from "node:assert/strict";
import { test } from "node:test";

import { isFull, isFullError } from "../lib/guardianLimit";

test("a child has two parents at most, and its own account is not one", () => {
  assert.equal(isFull(undefined), false);
  assert.equal(isFull([{}]), false);
  assert.equal(isFull([{}, { isKid: true }]), false);
  assert.equal(isFull([{}, { isKid: false }]), true);
  // From before the limit.
  assert.equal(isFull([{}, {}, {}]), true);
});

test("only the limit is told as the limit", () => {
  assert.equal(isFullError({ message: "child_full" }), true);
  assert.equal(isFullError(new Error("not_allowed")), false);
  assert.equal(isFullError(null), false);
});
