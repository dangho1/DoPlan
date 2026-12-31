import assert from "node:assert/strict";
import { test } from "node:test";
import { nextBirthday, runsOf, weekToPlan } from "../lib/weekAhead";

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
