import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getReminderStatus } from "../lib/reminders";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour);

describe("reminding about a request", () => {
  test("waits a day after it was sent", () => {
    const early = getReminderStatus(at(20, 12).toISOString(), null, at(21, 11));
    assert.equal(early.canRemind, false);
    assert.equal(early.nextAt.getTime(), at(21, 12).getTime());
    assert.equal(getReminderStatus(at(20, 12).toISOString(), null, at(21, 12)).canRemind, true);
  });

  test("waits a day after the last reminder", () => {
    const asked = at(1, 12).toISOString();
    assert.equal(getReminderStatus(asked, at(20, 12).toISOString(), at(21, 11)).canRemind, false);
    assert.equal(getReminderStatus(asked, at(20, 12).toISOString(), at(21, 13)).canRemind, true);
  });

  test("counts the days by the calendar", () => {
    assert.equal(getReminderStatus(at(20, 23).toISOString(), null, at(21, 1)).waitedDays, 1);
    assert.equal(getReminderStatus(at(20, 1).toISOString(), null, at(20, 23)).waitedDays, 0);
  });
});
