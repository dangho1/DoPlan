import assert from "node:assert/strict";
import { test } from "node:test";
import { trialReminderAt } from "../lib/trialReminder";

const ends = new Date(2027, 1, 2, 9, 30);
const trial = { active: true, inTrial: true, willRenew: true, expiresAt: ends.toISOString() };

test("said three days before, in the morning, also over a new month", () => {
  assert.deepEqual(trialReminderAt(trial, new Date(2027, 0, 3)), new Date(2027, 0, 30, 10));
});

test("two days before when the trial is short, and never when it is too late to end it", () => {
  assert.deepEqual(trialReminderAt(trial, new Date(2027, 0, 30, 10)), new Date(2027, 0, 31, 10));
  assert.equal(trialReminderAt(trial, new Date(2027, 0, 31, 10)), null);
});

test("nothing is said to whoever will not pay", () => {
  const now = new Date(2027, 0, 3);
  assert.equal(trialReminderAt({ ...trial, willRenew: false }, now), null);
  assert.equal(trialReminderAt({ ...trial, inTrial: false }, now), null);
  assert.equal(trialReminderAt({ ...trial, active: false }, now), null);
  assert.equal(trialReminderAt({ ...trial, expiresAt: null }, now), null);
  assert.equal(trialReminderAt({ ...trial, expiresAt: "soon" }, now), null);
});
