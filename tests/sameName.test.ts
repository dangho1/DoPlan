import assert from "node:assert/strict";
import { test } from "node:test";
import { sameName } from "../lib/names";

test("a name written to confirm", () => {
  assert.equal(sameName(" morgan ", "Morgan"), true);
  assert.equal(sameName("ÅSA", "Åsa "), true);
  assert.equal(sameName("Morg", "Morgan"), false);
  assert.equal(sameName("", ""), false);
  assert.equal(sameName(" ", "Morgan"), false);
});
