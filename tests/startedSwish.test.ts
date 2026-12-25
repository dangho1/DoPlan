import assert from "node:assert/strict";
import { test } from "node:test";
import { readStartedSwish, type StartedSwish } from "../lib/startedSwish";

const started: StartedSwish = {
  name: "Andy",
  sum: "250 kr",
  at: Date.UTC(2026, 11, 25, 12),
  paid: { kind: "answer", paymentId: "p1" },
};
const DAY = 24 * 60 * 60 * 1000;

test("a payment opened in Swish is remembered when the app was closed", () => {
  assert.deepEqual(readStartedSwish(JSON.stringify(started), started.at + 2 * DAY), started);
});

test("nobody is asked about an old payment, or when there is none", () => {
  assert.equal(readStartedSwish(JSON.stringify(started), started.at + 8 * DAY), null);
  assert.equal(readStartedSwish(null, started.at), null);
  assert.equal(readStartedSwish("null", started.at), null);
  assert.equal(readStartedSwish("{broken", started.at), null);
});
