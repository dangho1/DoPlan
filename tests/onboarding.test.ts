import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getGateStep } from "../lib/onboarding";

const base = {
  letInBefore: false,
  onboarding: undefined,
  failed: false,
  offline: false,
  country: "SE",
} as const;

describe("who gets into the app", () => {
  test("a country is not enough when the birthday is missing", () => {
    assert.equal(getGateStep({ ...base, onboarding: { state: "missing" } }), "ask");
    assert.equal(getGateStep({ ...base, onboarding: { state: "missing" }, country: null }), "ask");
  });

  test("being offline lets nobody new in", () => {
    assert.equal(getGateStep({ ...base, offline: true }), "offline");
    assert.equal(getGateStep({ ...base, offline: true, onboarding: { state: "missing" } }), "offline");
    assert.equal(getGateStep({ ...base, offline: true, letInBefore: true, country: null }), "open");
  });

  test("answered, or from before it was asked", () => {
    const done = { state: "done", country: null } as const;
    assert.equal(getGateStep({ ...base, onboarding: done }), "open");
    assert.equal(getGateStep({ ...base, onboarding: done, country: null }), "askCountry");
  });

  test("as before until the database has it", () => {
    const onboarding = { state: "notInstalled" } as const;
    assert.equal(getGateStep({ ...base, onboarding }), "open");
    assert.equal(getGateStep({ ...base, onboarding, country: null }), "askOld");
  });

  test("waits, and can be tried again", () => {
    assert.equal(getGateStep({ ...base, letInBefore: undefined }), "wait");
    assert.equal(getGateStep(base), "wait");
    assert.equal(getGateStep({ ...base, failed: true }), "retry");
  });
});
