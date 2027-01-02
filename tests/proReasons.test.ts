import assert from "node:assert/strict";
import { test } from "node:test";
import { proPitch } from "../lib/proReasons";

test("what was tried is the title, and is not told twice", () => {
  const { title, rest } = proPitch("groups", true);
  assert.equal(title, "groups");
  assert.deepEqual(rest, ["receipts", "recurring", "swish", "adults", "import"]);
});

test("without a reason, or with an unknown one, everything is told", () => {
  for (const reason of [undefined, "something"]) {
    assert.equal(proPitch(reason, true).title, null);
    assert.equal(proPitch(reason, true).rest.length, 6);
  }
});

test("Swish is only told where it is used", () => {
  assert.deepEqual(proPitch("swish", false), {
    title: null,
    rest: ["receipts", "recurring", "adults", "groups", "import"],
  });
});
