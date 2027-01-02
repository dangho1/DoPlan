import assert from "node:assert/strict";
import { test } from "node:test";
import { readStartedSwish, type StartedSwish } from "../lib/startedSwish";

const started: StartedSwish = {
  name: "Andy",
  sum: "250 kr",
  at: Date.UTC(2026, 11, 25, 12),
  paid: { paymentIds: ["p1"] },
};
const MINUTE = 60 * 1000;

test("whoever was in Swish long enough to pay is asked", () => {
  assert.deepEqual(readStartedSwish(JSON.stringify(started), started.at + MINUTE), started);
  assert.deepEqual(readStartedSwish(JSON.stringify(started), started.at + 90 * MINUTE), started);
});

test("coming right back, or much later, is not a payment", () => {
  assert.equal(readStartedSwish(JSON.stringify(started), started.at + 2000), null);
  assert.equal(readStartedSwish(JSON.stringify(started), started.at + 25 * 60 * MINUTE), null);
  assert.equal(readStartedSwish(null, started.at), null);
  assert.equal(readStartedSwish("null", started.at), null);
  assert.equal(readStartedSwish("{broken", started.at), null);
});
