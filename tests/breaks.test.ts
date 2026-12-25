import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BREAK_TYPE, isBreak, isDayOff } from "../lib/calendar/breaks";

describe("days off", () => {
  test("only an event of that kind is one", () => {
    assert.equal(isBreak({ event_type: BREAK_TYPE }), true);
    assert.equal(isBreak({ event_type: "scheduled" }), false);
    assert.equal(isBreak({ event_type: null }), false);
    assert.equal(isBreak({}), false);
  });

  test("a declined one does not mark the day", () => {
    assert.equal(isDayOff([{}, { isBreak: true }]), true);
    assert.equal(isDayOff([{ isBreak: true, isDeclined: true }]), false);
    assert.equal(isDayOff([{}]), false);
    assert.equal(isDayOff([]), false);
  });
});
