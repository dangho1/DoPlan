import assert from "node:assert/strict";
import { test } from "node:test";
import { nextBirthday, readWeekNotice, runsOf, weekNotices, weekToPlan } from "../lib/weekAhead";

test("the week is looked at on Sunday and Monday, also over New Year", () => {
  assert.deepEqual(weekToPlan(new Date(2027, 0, 3, 20)), new Date(2027, 0, 4));
  assert.deepEqual(weekToPlan(new Date(2027, 0, 4, 7)), new Date(2027, 0, 4));
  assert.equal(weekToPlan(new Date(2026, 11, 31)), null);
});

test("days in a row are one", () => {
  assert.deepEqual(runsOf(["a", "a", "b", null, "b", "a", "a"]), [
    { label: "a", from: 0, to: 1 },
    { label: "b", from: 2, to: 2 },
    { label: "b", from: 4, to: 4 },
    { label: "a", from: 5, to: 6 },
  ]);
  assert.deepEqual(runsOf([null, null]), []);
});

test("the nearest birthday that is soon, with twins together", () => {
  const today = new Date(2026, 11, 31, 23);
  const child = (name: string, date_of_birth: string | null) => ({ name, date_of_birth });
  assert.deepEqual(
    nextBirthday(
      [child("Dodo", "2018-01-10"), child("Toto ", "2018-01-05"), child("Ada", "2018-01-05"), child("Bo", null)],
      today,
    ),
    { names: ["Toto", "Ada"], days: 5 },
  );
  // Tomorrow is on Home already, and summer is far away.
  assert.equal(nextBirthday([child("Dodo", "2018-01-01"), child("Toto", "2018-07-01")], today), null);
  // No 29th of February in 2027.
  assert.equal(nextBirthday([child("Dodo", "2020-02-29")], new Date(2027, 1, 10)), null);
});

test("the notice comes on the next Sunday, and the one after", () => {
  const days = (now: Date) => weekNotices(now, "18:00");
  assert.deepEqual(days(new Date(2026, 11, 31, 20)), [
    { at: new Date(2027, 0, 3, 18), monday: new Date(2027, 0, 4) },
    { at: new Date(2027, 0, 10, 18), monday: new Date(2027, 0, 11) },
  ]);
  assert.deepEqual(days(new Date(2027, 0, 3, 17, 59))[0].at, new Date(2027, 0, 3, 18));
  assert.deepEqual(days(new Date(2027, 0, 3, 18))[0].at, new Date(2027, 0, 10, 18));
});

test("the notice is on until it is turned off", () => {
  assert.equal(readWeekNotice(undefined), "18:00");
  assert.equal(readWeekNotice("off"), null);
  assert.equal(readWeekNotice("20:30"), "20:30");
  assert.equal(readWeekNotice("25:00"), "18:00");
});
