import assert from "node:assert/strict";
import { test } from "node:test";
import { firstSteps } from "../lib/firstSteps";

const nothing = { hasPlans: false, hasTodos: false, withoutBirthday: 1 };

test("each step goes away once it is done", () => {
  assert.deepEqual(firstSteps({ household: "alone", ...nothing }), ["plan", "birthday", "todo"]);
  assert.deepEqual(firstSteps({ household: "together", ...nothing, hasPlans: true }), ["birthday", "todo"]);
  assert.deepEqual(
    firstSteps({ household: "alone", hasPlans: true, hasTodos: true, withoutBirthday: 0 }),
    [],
  );
});

test("no birthdays without children, and nothing for those who live apart", () => {
  assert.deepEqual(firstSteps({ household: "none", ...nothing, withoutBirthday: 0 }), ["plan", "todo"]);
  assert.deepEqual(firstSteps({ household: "apart", ...nothing }), []);
  assert.deepEqual(firstSteps({ household: null, ...nothing }), []);
});
