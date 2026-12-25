import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getFamilyDebts,
  getLooseRequests,
  getPeriodStart,
  isOwnCost,
  sumByCurrency,
} from "../lib/familyExpenses";

const person = (userId: string) => ({ userId, name: userId, amount: 0 });
const debt = (from: string, to: string, amount: number) => ({
  from: person(from),
  to: person(to),
  amount,
});
const child = (childId: string, debts: ReturnType<typeof debt>[], extra = {}) => ({
  childId,
  currency: "SEK",
  debts,
  payments: [],
  ...extra,
});

test("a period starts on its first day, and a week on Monday", () => {
  const sunday = new Date(2026, 10, 1);
  assert.equal(getPeriodStart("week", sunday), "2026-10-26");
  assert.equal(getPeriodStart("week", new Date(2026, 9, 26)), "2026-10-26");
  assert.equal(getPeriodStart("month", sunday), "2026-11-01");
  assert.equal(getPeriodStart("year", sunday), "2026-01-01");
  assert.equal("1999-01-01" >= getPeriodStart("total", sunday), true);
});

test("currencies are never added together", () => {
  assert.deepEqual(
    sumByCurrency([
      { currency: "SEK", amount: 10 },
      { currency: "EUR", amount: 5 },
      { currency: "SEK", amount: 2 },
    ]),
    [
      { currency: "SEK", amount: 12 },
      { currency: "EUR", amount: 5 },
    ],
  );
});

test("debts for several children become one, whichever way they go", () => {
  const [one, ...rest] = getFamilyDebts(
    [child("a", [debt("me", "b", 50)]), child("b", [debt("b", "me", 80)])],
    "me",
  );
  assert.equal(rest.length, 0);
  assert.deepEqual([one.from.userId, one.to.userId, one.amount], ["b", "me", 30]);
  assert.deepEqual(one.parts, [
    { childId: "a", amount: -50 },
    { childId: "b", amount: 80 },
  ]);
});

test("one that evens out is still there, as each child is not settled", () => {
  const [one] = getFamilyDebts(
    [child("a", [debt("me", "b", 50)]), child("b", [debt("b", "me", 50)])],
    "me",
  );
  assert.equal(one.amount, 0);
  assert.equal(one.parts.length, 2);
});

test("people who share no child never owe each other, and yours come first", () => {
  const debts = getFamilyDebts(
    [child("a", [debt("c", "b", 900)]), child("b", [debt("me", "b", 50)])],
    "me",
  );
  assert.deepEqual(
    debts.map(({ from, to }) => `${from.userId}>${to.userId}`),
    ["me>b", "c>b"],
  );
});

test("a payment for two children is there once, and other currencies stay apart", () => {
  const payment = {
    id: "p",
    from_user_id: "me",
    to_user_id: "b",
    created_by: "me",
    status: "requested",
    amount: 60,
    child_ids: ["a", "b"],
  };
  const [sek, eur] = getFamilyDebts(
    [
      child("a", [debt("me", "b", 50)], { payments: [payment] }),
      child("b", [debt("me", "b", 50)], { payments: [payment] }),
      child("c", [debt("me", "b", 5)], { currency: "EUR" }),
    ],
    "me",
  );
  assert.deepEqual([sek.amount, sek.open.length, sek.rest.amount], [100, 1, 40]);
  assert.deepEqual(sek.rest.parts, [
    { childId: "a", amount: 20 },
    { childId: "b", amount: 20 },
  ]);
  assert.deepEqual([eur.currency, eur.amount, eur.open.length], ["EUR", 5, 0]);
});

test("what is left can go the other way", () => {
  const payment = {
    id: "p",
    from_user_id: "me",
    to_user_id: "b",
    created_by: "me",
    status: "requested",
    amount: 50,
    child_id: "a",
  };
  const [one] = getFamilyDebts(
    [
      child("a", [debt("me", "b", 50)], { payments: [payment] }),
      child("b", [debt("b", "me", 30)]),
    ],
    "me",
  );
  assert.deepEqual([one.from.userId, one.amount], ["me", 20]);
  assert.deepEqual([one.rest.from.userId, one.rest.amount], ["b", 30]);
  assert.deepEqual(one.rest.parts, [{ childId: "b", amount: 30 }]);
});

describe("requests in the overview of the family", () => {
  const request = {
    id: "p",
    from_user_id: "b",
    to_user_id: "me",
    created_by: "me",
    status: "requested",
    amount: 60,
  };

  test("one without a child is a cost of its own, unless refused or taken back", () => {
    assert.equal(isOwnCost(request), true);
    assert.equal(isOwnCost({ ...request, status: "pending" }), true);
    assert.equal(isOwnCost({ ...request, status: "refused" }), false);
    assert.equal(isOwnCost({ ...request, status: "cancelled" }), false);
    assert.equal(isOwnCost({ ...request, child_id: "a" }), false);
  });

  test("what is not paid is there once, with the debt or by itself", () => {
    const loose = getLooseRequests(
      [
        { ...request, id: "with the debt", child_id: "a" },
        { ...request, id: "alone" },
        { ...request, id: "never came", status: "declined" },
        { ...request, id: "never came, for a child", status: "declined", child_id: "a" },
        { ...request, id: "paid", status: "pending" },
        { ...request, id: "refused", status: "refused" },
      ],
      [{ open: [{ ...request, id: "with the debt" }] }],
    );
    assert.deepEqual(loose.map(({ id }) => id), ["alone", "never came"]);
  });
});
