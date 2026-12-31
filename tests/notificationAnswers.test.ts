import assert from "node:assert/strict";
import { test } from "node:test";
import { readAnswer } from "../lib/notificationAnswers";

test("a button answers exactly what the notice is about", () => {
  assert.deepEqual(readAnswer("done", { todoIds: ["a", "b"] }), { kind: "todosDone", ids: ["a", "b"] });
  assert.deepEqual(readAnswer("approve", { requestId: "r" }), {
    kind: "custody",
    id: "r",
    decision: "approved",
  });
  assert.deepEqual(readAnswer("decline", { requestId: "r" }), {
    kind: "custody",
    id: "r",
    decision: "rejected",
  });
});

test("tapping the notice, or a button without what it is about, answers nothing", () => {
  assert.equal(readAnswer("expo.modules.notifications.actions.DEFAULT", { requestId: "r" }), null);
  assert.equal(readAnswer("approve", { target: "child" }), null);
  assert.equal(readAnswer("approve", undefined), null);
  assert.equal(readAnswer("done", { todoIds: [] }), null);
  assert.equal(readAnswer("done", { requestId: "r" }), null);
});
