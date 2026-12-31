import assert from "node:assert/strict";
import { test } from "node:test";
import { getSharedBalances, getFirstSharers, isSharedCosts, sharedCostCurrency, sharedCostId } from "../lib/sharedCosts";

const SEK = sharedCostId("SEK");
const people = ["me", "an", "bo"].map((userId) => ({ userId, name: userId }));
const cost = (id: string, payerId: string, shared_with: string[], amount: number, extra = {}) => ({
  id,
  payerId,
  shared_with,
  amount,
  paid: false,
  date: "2026-12-30",
  ...extra,
});
const paid = (from: string, to: string, amount: number, extra = {}) => ({
  from_user_id: from,
  to_user_id: to,
  created_by: from,
  status: "pending",
  child_ids: [SEK],
  amount,
  ...extra,
});
const debtsOf = (costs: ReturnType<typeof cost>[], payments: ReturnType<typeof paid>[] = []) =>
  getSharedBalances("me", people, costs, payments, SEK).debts.map(
    ({ from, to, amount }) => `${from.userId}>${to.userId} ${amount}`,
  );

test("a currency has an id of its own, and a child is never one", () => {
  assert.equal(SEK, "00000000-0000-4000-8000-53454b000000");
  assert.equal(sharedCostCurrency(sharedCostId("EUR")), "EUR");
  assert.equal(isSharedCosts("7d0e18f2-106c-47d8-a0dd-1959201a5145"), false);
  assert.equal(isSharedCosts("personal"), false);
  assert.equal(isSharedCosts(undefined), false);
});

test("a cost is owed by each of those who share it", () => {
  assert.deepEqual(debtsOf([cost("1", "me", ["me", "an", "bo"], 300)]), ["an>me 100", "bo>me 100"]);
  assert.deepEqual(debtsOf([cost("1", "an", ["me", "an"], 300)]), ["me>an 150"]);
});

test("what an owes me is not passed on to bo", () => {
  assert.deepEqual(debtsOf([cost("1", "me", ["me", "an"], 200), cost("2", "bo", ["me", "bo"], 200)]), [
    "an>me 100",
    "me>bo 100",
  ]);
});

test("it evens out between the same two, and payments count", () => {
  const costs = [cost("1", "me", ["me", "an"], 200), cost("2", "an", ["me", "an"], 60)];
  assert.deepEqual(debtsOf(costs), ["an>me 70"]);
  assert.deepEqual(debtsOf(costs, [paid("an", "me", 70)]), []);
  assert.deepEqual(debtsOf(costs, [paid("an", "me", 70, { status: "requested" })]), ["an>me 70"]);
});

test("one payment for a child too only takes its own part", () => {
  const both = paid("an", "me", 150, { child_ids: ["child", SEK], child_parts: { child: 50, [SEK]: 100 } });
  assert.deepEqual(debtsOf([cost("1", "me", ["me", "an"], 200)], [both]), []);
});

test("uneven parts, what is only mine and what others share", () => {
  assert.deepEqual(
    debtsOf([
      cost("1", "me", ["me", "an"], 100, { share_weights: { me: 30, an: 70 } }),
      cost("2", "me", ["me"], 500),
      cost("3", "bo", ["bo", "an"], 500),
    ]),
    ["an>me 70"],
  );
});

test("a cost is open until everybody has paid, and what I am owed is added up", () => {
  const costs = [cost("1", "me", ["me", "an", "bo"], 300), cost("2", "me", ["me"], 50)];
  const one = getSharedBalances("me", people, costs, [paid("an", "me", 100)], SEK);
  assert.deepEqual([...one.openExpenses], ["1"]);
  assert.equal(one.balances[0].amount, 100);
  const all = getSharedBalances("me", people, costs, [paid("an", "me", 100), paid("bo", "me", 100)], SEK);
  assert.equal(all.openExpenses.size, 0);
});

test("a new one is shared as the last one was, else with those I live with", () => {
  const last = (at: string, shared_with: string[], user_id = "me") => ({ user_id, created_at: at, shared_with });
  const known = ["me", "an", "bo"];
  assert.deepEqual(getFirstSharers("me", [], known, []), ["me"]);
  assert.deepEqual(getFirstSharers("me", [], known, ["an"]), ["me", "an"]);
  assert.deepEqual(
    getFirstSharers("me", [last("1", ["me"]), last("3", ["bo"], "bo"), last("2", ["me", "bo"])], known, ["an"]),
    ["me", "bo"],
  );
  assert.deepEqual(getFirstSharers("me", [last("1", ["gone"])], known, []), ["me"]);
});
