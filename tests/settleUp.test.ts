import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { currencyForRegion } from "../lib/currency";
import { regionOf } from "../lib/region";
import {
  applyPayments,
  isLapsedPayment,
  getBalances,
  getDebts,
  getOthersShare,
  getExpenseOwner,
  getChildPart,
  getOpenExpenses,
  getOpenPayments,
  getAmountInside,
  getPaymentChildren,
  getRemainder,
  getRest,
  scaleParts,
  splitRequest,
  canPay,
  getChildPayer,
  isOwedToChild,
  onlyMyPart,
  getDefaultSharers,
  withSharers,
  getShares,
  getSplit,
  getSplitChoice,
  getSplitFields,
  getPaymentStatus,
  isExpenseSettled,
  isPaymentToAnswer,
  parseAmount,
} from "../lib/settleUp";
import { isForeignNumber, swishNumber, swishUrl } from "../lib/swish";

describe("region and currency", () => {
  test("a phone in Australia starts with Australian dollars", () => {
    assert.equal(regionOf("en-AU", "Australia/Sydney"), "AU");
    assert.equal(currencyForRegion("AU"), "AUD");
  });

  test("a phone in Sweden is Swedish, whatever its language", () => {
    assert.equal(regionOf("en-US", "Europe/Stockholm"), "SE");
    assert.equal(regionOf("sv-SE", "Asia/Bangkok"), "SE");
    assert.equal(currencyForRegion("SE"), "SEK");
  });

  test("other countries", () => {
    assert.equal(regionOf("zh-Hans-CN", "Asia/Shanghai"), "CN");
    assert.equal(regionOf("en", undefined), null);
    assert.equal(currencyForRegion("FI"), "EUR");
    assert.equal(currencyForRegion("TH"), "USD");
  });
});

describe("swishNumber", () => {
  test("Swedish mobile numbers, however they are written", () => {
    for (const phone of ["070-123 45 67", "+46701234567", "+46 (0)70 123 45 67", "0046701234567"]) {
      assert.equal(swishNumber(phone, true), "0701234567");
    }
    assert.equal(swishNumber("+46 70 123 45 67", false), "0701234567");
  });

  test("never a number from elsewhere, or none", () => {
    // A landline in Queensland, and an Australian mobile.
    assert.equal(swishNumber("07 3123 4567", false), null);
    assert.equal(swishNumber("+61 412 345 678", true), null);
    assert.equal(swishNumber("08-123 456 78", true), null);
    assert.equal(swishNumber(null, true), null);
  });
});

test("the Swish link has the number, the sum and the message", () => {
  assert.equal(
    swishUrl({ number: "0701234567", amount: 350.5, message: "DoPlan & Åsa" }),
    "https://app.swish.nu/1/p/sw/?sw=46701234567&amt=350.50&msg=DoPlan%20%C3%85sa",
  );
  assert.match(swishUrl({ number: "0701234567", amount: 350, message: "x" }), /amt=350&/);
});

describe("settling up", () => {
  const balances = [
    { userId: "a", name: "Ada", amount: 350 },
    { userId: "b", name: "Bo", amount: -350 },
  ];
  const debts = (payments: Parameters<typeof applyPayments>[1]) =>
    getDebts(applyPayments(balances, payments)).map(
      ({ from, to, amount }) => `${from.name}>${to.name} ${amount}`,
    );

  test("what has been paid is no longer owed", () => {
    assert.deepEqual(debts([]), ["Bo>Ada 350"]);
    assert.deepEqual(debts([{ from_user_id: "b", to_user_id: "a", amount: 100 }]), ["Bo>Ada 250"]);
    assert.deepEqual(debts([{ from_user_id: "b", to_user_id: "a", amount: 350 }]), []);
  });

  test("too much paid is owed back, and someone who has left is not counted", () => {
    assert.deepEqual(debts([{ from_user_id: "b", to_user_id: "a", amount: 400 }]), ["Ada>Bo 50"]);
    assert.deepEqual(debts([{ from_user_id: "b", to_user_id: "gone", amount: 100 }]), ["Bo>Ada 350"]);
  });

  test("a sum that cannot be split evenly is settled when paid", () => {
    const thirds = [
      { userId: "a", name: "Ada", amount: 200 / 3 },
      { userId: "b", name: "Bo", amount: -100 / 3 },
      { userId: "c", name: "Cy", amount: -100 / 3 },
    ];
    const first = getDebts(thirds);
    assert.deepEqual(first.map(({ amount }) => amount), [33.33, 33.33]);
    const paid = first.map(({ from, to, amount }) => ({
      from_user_id: from.userId,
      to_user_id: to.userId,
      amount,
    }));
    assert.deepEqual(getDebts(applyPayments(thirds, paid)), []);
  });
});

describe("who has said that it is paid", () => {
  test("a payment", () => {
    assert.equal(getPaymentStatus({ created_by: "payer", to_user_id: "receiver" }), "pending");
    assert.equal(getPaymentStatus({ created_by: "receiver", to_user_id: "receiver" }), "confirmed");
    const answered = { created_by: "payer", to_user_id: "receiver", status: "confirmed" };
    assert.equal(getPaymentStatus(answered), "confirmed");
  });

  test("an expense", () => {
    assert.equal(isExpenseSettled({ paid: true, paid_confirmed_by: "a" }, "a"), true);
    assert.equal(isExpenseSettled({ paid: true, paid_confirmed_by: "b" }, "a"), false);
    assert.equal(isExpenseSettled({ paid: true }, "a"), false);
    assert.equal(isExpenseSettled({ paid: false, paid_confirmed_by: "a" }, "a"), false);
  });

  test("the payer decides over an expense, else who added it", () => {
    const expense = { payer_user_id: "a", user_id: "b" };
    assert.equal(getExpenseOwner(expense, ["a", "b"]), "a");
    assert.equal(getExpenseOwner(expense, ["b", "c"]), "b");
    assert.equal(getExpenseOwner({ ...expense, payer_user_id: null }, ["a", "b"]), "b");
    assert.equal(getExpenseOwner(expense, ["c"]), null);
  });
});

describe("who splits an expense", () => {
  const family = [
    { userId: "a", name: "Ada" },
    { userId: "b", name: "Bo" },
    { userId: "c", name: "Cy" },
  ];
  const debts = (
    shared_with: string[] | null,
    payments: Parameters<typeof getBalances>[2] = [],
    more: Partial<Parameters<typeof getBalances>[1][number]> = {},
  ) =>
    getDebts(
      getBalances(family, [{ amount: 300, paid: false, payerId: "a", shared_with, ...more }], payments),
    ).map(({ from, to, amount }) => `${from.name}>${to.name} ${amount}`);

  test("everyone, two of them, or one alone", () => {
    assert.deepEqual(debts(null), ["Bo>Ada 100", "Cy>Ada 100"]);
    assert.deepEqual(debts(["a", "b"]), ["Bo>Ada 150"]);
    assert.deepEqual(debts(["b"]), ["Bo>Ada 300"]);
    assert.deepEqual(debts(["a"]), []);
    // Someone who has left the family is not counted.
    assert.deepEqual(debts(["a", "b", "gone"]), ["Bo>Ada 150"]);
  });

  test("a request is not money, a payment is, until the money never came", () => {
    const payment = { from_user_id: "b", to_user_id: "a", created_by: "a", amount: 150 };
    assert.deepEqual(debts(["a", "b"], [{ ...payment, status: "requested" }]), ["Bo>Ada 150"]);
    assert.deepEqual(debts(["a", "b"], [{ ...payment, status: "pending" }]), []);
    assert.deepEqual(debts(["a", "b"], [{ ...payment, status: "declined" }]), ["Bo>Ada 150"]);
    // Whoever got it deleted their account before confirming: not owed again.
    assert.deepEqual(
      debts(["a", "b"], [{ ...payment, status: "unconfirmed" }]),
      debts(["a", "b"], [{ ...payment, status: "confirmed" }]),
    );
    assert.deepEqual(debts(["a", "b"], [{ ...payment, status: "confirmed" }]), []);
  });

  test("an odd sum asked for in half is settled when paid", () => {
    const payment = { from_user_id: "b", to_user_id: "a", created_by: "a", status: "confirmed" };
    assert.deepEqual(debts(["a", "b"], [{ ...payment, amount: 12.53 }], { amount: 25.05 }), []);
  });

  test("the part others owe", () => {
    const expense = { amount: 300, paid: false, payerId: "a" };
    assert.equal(getOthersShare(expense, ["a", "b", "c"]), 200);
    assert.equal(getOthersShare({ ...expense, shared_with: ["b"] }, ["a", "b", "c"]), 300);
    assert.equal(getOthersShare({ ...expense, shared_with: ["a"] }, ["a", "b", "c"]), 0);
  });
});

test("who a payment waits for", () => {
  const payment = { from_user_id: "payer", to_user_id: "receiver", created_by: "receiver" };
  assert.equal(isPaymentToAnswer({ ...payment, status: "requested" }, "payer"), true);
  assert.equal(isPaymentToAnswer({ ...payment, status: "requested" }, "receiver"), false);
  assert.equal(isPaymentToAnswer({ ...payment, status: "pending" }, "receiver"), false);
  assert.equal(isPaymentToAnswer({ ...payment, status: "confirmed" }, "receiver"), false);
});

test("a sum as people write it", () => {
  assert.equal(parseAmount("1 250,50"), 1250.5);
  assert.equal(parseAmount("99.995"), 100);
  assert.equal(parseAmount("12kr"), null);
  assert.equal(parseAmount("0"), null);
  assert.equal(parseAmount(""), null);
});

test("what is asked for already is not asked for again", () => {
  const person = (userId: string) => ({ userId, name: userId, amount: 0 });
  const debt = { from: person("b"), to: person("a"), amount: 300 };
  const payment = { from_user_id: "b", to_user_id: "a", created_by: "a", amount: 100 };
  const open = getOpenPayments(
    [
      { ...payment, status: "requested" },
      { ...payment, status: "refused" },
      { ...payment, status: "pending", from_user_id: "c" },
    ],
    debt,
  );
  assert.equal(open.length, 1);
  assert.equal(getRest(debt, open).amount, 200);
  assert.equal(getRest(debt, [{ ...open[0], amount: 500 }]).amount, 0);
});

test("a payment for several children counts a part for each", () => {
  const payment = { from_user_id: "b", to_user_id: "a", created_by: "a", status: "confirmed" };
  const people = [
    { userId: "a", name: "Ada" },
    { userId: "b", name: "Bo" },
  ];
  const several = { ...payment, amount: 100, child_id: null, child_ids: ["x", "y", "z"] };
  assert.deepEqual(getPaymentChildren(several), ["x", "y", "z"]);
  assert.deepEqual(getPaymentChildren({ child_id: "x" }), ["x"]);
  assert.deepEqual(getPaymentChildren({ child_id: null }), []);
  assert.equal(getChildPart({ amount: 90, child_id: "x" }), 90);
  // 100 is split as 33.34, 33.33 and 33.33: every child ends up even.
  for (const amount of [33.34, 33.33]) {
    const expense = { amount, paid: false, payerId: "a", shared_with: ["b"] };
    assert.deepEqual(getDebts(getBalances(people, [expense], [several])), []);
  }
});

test("Swish gets the same words", () => {
  const message = (text: string) =>
    decodeURIComponent(swishUrl({ number: "0701234567", amount: 250, message: text }).split("msg=")[1]);
  assert.equal(message("Skor till skolan!"), "Skor till skolan!");
  assert.equal(message("Keps & vantar (blå)"), "Keps vantar (blå)");
  assert.equal(message("Kafé 🎄 50%"), "Kafe 50");
});

test("different amounts for each of them", () => {
  const ids = ["a", "b", "c"];
  const expense = { amount: 500, paid: false, payerId: "a", shared_with: ["a", "b"], share_weights: { a: 380, b: 120 } };
  assert.equal(getOthersShare(expense, ids), 120);
  // The proportions stay when the amount changes, and across several children.
  assert.equal(getOthersShare({ ...expense, amount: 250 }, ids), 60);
  // Whoever has left is not counted, and nonsense falls back to splitting equally.
  assert.deepEqual(getShares(expense, ["a", "c"]), [{ id: "a", part: 1 }]);
  assert.deepEqual(getShares({ shared_with: ["a", "b"], share_weights: { a: "x", b: -1 } }, ids), [
    { id: "a", part: 0.5 },
    { id: "b", part: 0.5 },
  ]);
  assert.equal(getRemainder(500, [120]), 380);
  assert.equal(getRemainder(0.3, [0.1, 0.2]), 0);
  assert.equal(getRemainder(100, [120]), null);
  assert.equal(getRemainder(100, [null]), null);
});

test("what is filled in is what is saved, and read back", () => {
  const ids = ["me", "b", "c"];
  assert.deepEqual(getSplitFields({ sharers: ids, parts: null }, 500, "me", ids), {});
  assert.deepEqual(getSplitFields({ sharers: ["me", "b"], parts: null }, 500, "me", ids), {
    shared_with: ["me", "b"],
  });

  const uneven = { sharers: ids, parts: { b: "120", c: "0" } };
  assert.equal(getSplit(uneven, 500, "me").remainder, 380);
  const saved = getSplitFields(uneven, 500, "me", ids);
  assert.deepEqual(saved, { shared_with: ["me", "b"], share_weights: { me: 380, b: 120 } });
  assert.deepEqual(getSplitChoice({ amount: 500, ...saved }, ids), {
    sharers: ["me", "b"],
    parts: { me: "380", b: "120" },
  });
  // Back to all, equally.
  assert.deepEqual(getSplitFields({ sharers: ids, parts: null }, 500, "me", ids, saved), {
    share_weights: null,
    shared_with: null,
  });

  // More than all of it, or one left empty.
  assert.equal(getSplitFields({ sharers: ids, parts: { b: "600", c: "0" } }, 500, "me", ids), null);
  assert.equal(getSplitFields({ sharers: ids, parts: { b: "100" } }, 500, "me", ids), null);
  // Without you, the first one stands for the rest.
  assert.equal(getSplit({ sharers: ["b", "c"], parts: { c: "100" } }, 500, "me").lastSharer, "b");
});

test("a payment for several children clears the exact debt of each", () => {
  const people = ["me", "b"].map((userId) => ({ userId, name: userId }));
  const cost = (payerId: string, amount: number) => ({ amount, paid: false, payerId });
  const paid = {
    from_user_id: "me",
    to_user_id: "b",
    created_by: "b",
    status: "confirmed",
    amount: 20,
    child_ids: ["x", "y"],
    child_parts: { x: 50, y: -30 },
  };
  // I owe 50 for x, and am owed 30 for y.
  assert.deepEqual(getDebts(getBalances(people, [cost("b", 100)], [paid], "x")), []);
  assert.deepEqual(getDebts(getBalances(people, [cost("me", 60)], [paid], "y")), []);

  // While it is asked for, neither of them can be asked for again.
  const asked = { ...paid, status: "requested" };
  for (const [child, payer, amount] of [["x", "b", 100], ["y", "me", 60]] as const) {
    const [debt] = getDebts(getBalances(people, [cost(payer, amount)], [asked], child));
    const open = getOpenPayments([asked], debt, child);
    assert.equal(open.length, 1);
    assert.equal(getRest(debt, open, child).amount, 0);
  }
});

test("another sum keeps the proportions and adds up to the cent", () => {
  const parts = [
    { childId: "x", amount: 50 },
    { childId: "y", amount: 50 },
    { childId: "z", amount: 50 },
  ];
  const scaled = scaleParts(parts, 100);
  assert.deepEqual(scaled.map(({ amount }) => amount), [33.34, 33.33, 33.33]);
  assert.deepEqual(scaleParts(parts, 150), parts);
});

test("payments cover the oldest expenses first", () => {
  const people = ["a", "b"].map((userId) => ({ userId, name: userId }));
  const cost = (id: string, date: string, more = {}) => ({
    id,
    date,
    amount: 100,
    paid: false,
    payerId: "a",
    ...more,
  });
  const costs = [
    cost("old", "2026-01-01"),
    cost("new", "2026-02-01"),
    cost("own", "2026-03-01", { shared_with: ["a"] }),
    cost("ticked", "2026-03-01", { paid: true, paid_confirmed_by: "a" }),
  ];
  const payment = (amount: number) => ({
    from_user_id: "b",
    to_user_id: "a",
    created_by: "a",
    status: "confirmed",
    amount,
  });
  const open = (amount: number) => [
    ...getOpenExpenses(costs, getBalances(people, costs, [payment(amount)])),
  ];
  assert.deepEqual(open(0.001), ["new", "old"]);
  assert.deepEqual(open(50), ["new"]);
  assert.deepEqual(open(100), []);
});

test("a request to several people always adds up to the cent", () => {
  assert.deepEqual(splitRequest(100, "half", ["a", "b"]), {
    amounts: { a: 33.33, b: 33.33 },
    mine: 33.34,
  });
  assert.deepEqual(splitRequest(100, "whole", ["a", "b", "c"]), {
    amounts: { a: 33.34, b: 33.33, c: 33.33 },
    mine: 0,
  });
  assert.deepEqual(splitRequest(100, "other", ["a", "b"], { a: "20,50", b: "60" }), {
    amounts: { a: 20.5, b: 60 },
    mine: 19.5,
  });
});

test("one person pays half, or all of it", () => {
  assert.deepEqual(splitRequest(500, "half", ["a"]), { amounts: { a: 250 }, mine: 250 });
  assert.deepEqual(splitRequest(500, "whole", ["a"]), { amounts: { a: 500 }, mine: 0 });
});

test("nobody can be asked for nothing or for more than the whole", () => {
  assert.equal(splitRequest(null, "half", ["a"]), null);
  assert.equal(splitRequest(100, "half", []), null);
  assert.equal(splitRequest(0.01, "whole", ["a", "b"]), null);
  assert.equal(splitRequest(100, "other", ["a", "b"], { a: "50" }), null);
  assert.equal(splitRequest(100, "other", ["a", "b"], { a: "50", b: "51" }), null);
});

test("a child with an account only shares a cost when chosen", () => {
  const members = [
    { user_id: "mum", birth_date: "1985-01-01" },
    { user_id: "dad", birth_date: null },
    { user_id: "teen", birth_date: "2010-06-15" },
  ];
  const cost = { date: "2026-12-24", amount: 100, shared_with: null as string[] | null };
  assert.deepEqual(getDefaultSharers(members, cost.date), ["mum", "dad"]);
  assert.deepEqual(withSharers(cost, members).shared_with, ["mum", "dad"]);
  assert.deepEqual(withSharers({ ...cost, shared_with: ["teen"] }, members).shared_with, ["teen"]);
  // From the birthday on, but not for what was split before it.
  assert.deepEqual(withSharers({ ...cost, date: "2028-06-14" }, members).shared_with, ["mum", "dad"]);
  assert.equal(withSharers({ ...cost, date: "2028-06-15" }, members).shared_with, null);
  // Adults only: nothing to fill in. Only children: they are all there is.
  assert.equal(withSharers(cost, members.slice(0, 2)).shared_with, null);
  assert.deepEqual(getDefaultSharers(members.slice(2), cost.date), ["teen"]);
});

test("choosing the child is saved, and choosing the adults is not", () => {
  const adults = ["mum", "dad"];
  assert.deepEqual(getSplitFields({ sharers: ["dad", "mum"], parts: null }, 100, "mum", adults), {});
  assert.deepEqual(
    getSplitFields({ sharers: ["mum", "dad", "teen"], parts: null }, 100, "mum", adults),
    { shared_with: ["mum", "dad", "teen"] },
  );
});

test("a child can pay from the age of 13", () => {
  const child = { user_id: "child", birth_date: "2013-12-24" };
  assert.equal(canPay(child, "2026-12-23"), false);
  assert.equal(canPay(child, "2026-12-24"), true);
  assert.equal(canPay({ user_id: "x", birth_date: "0000-00-00" }, "2026-12-24"), true);
});

test("knows a number that cannot have Swish", () => {
  assert.equal(isForeignNumber("+45 12 34 56 78"), true);
  assert.equal(isForeignNumber("0045 12345678"), true);
  assert.equal(isForeignNumber("+46 70 123 45 67"), false);
  assert.equal(isForeignNumber("070-123 45 67"), false);
  assert.equal(isForeignNumber(null), false);
});

test("someone with a child's account is not an adult, whatever the birthday says", () => {
  const members = [{ user_id: "mum" }, { user_id: "teen", isKid: true, birth_date: "2000-01-01" }];
  assert.deepEqual(getDefaultSharers(members, "2026-12-24"), ["mum"]);
  assert.equal(canPay(members[1], "2026-12-24"), true);
});

test("a child only sees their own part of what others have paid", () => {
  const members = ["mum", "dad", "teen"];
  const cost = { amount: 90, paid: false, payerId: "mum", shared_with: members };
  const mine = onlyMyPart(cost, "teen", members);
  assert.equal(getOthersShare(mine, members), 30);
  assert.equal(onlyMyPart({ ...cost, shared_with: ["dad"] }, "teen", members).amount, 0);
  const own = { ...cost, payerId: "teen" };
  assert.equal(onlyMyPart(own, "teen", members), own);
});

describe("a child who paid without an account", () => {
  const morgan = { id: "morgan", name: "Morgan ", date_of_birth: "2013-12-25" };
  const adults = [{ user_id: "thai" }, { user_id: "andy" }];

  test("can be chosen from 13, or when the birthday is unknown", () => {
    assert.deepEqual(getChildPayer(morgan, adults, "2026-12-25"), { id: "morgan", name: "Morgan" });
    assert.equal(getChildPayer(morgan, adults, "2026-12-24"), null);
    assert.ok(getChildPayer({ ...morgan, date_of_birth: null }, adults, "2026-12-24"));
  });

  test("is not there twice when they have an account", () => {
    const kid = { user_id: "kid", isKid: true };
    assert.equal(getChildPayer(morgan, [...adults, kid], "2026-12-25"), null);
    assert.equal(getChildPayer(undefined, adults, "2026-12-25"), null);
  });

  test("is owed until it is ticked off", () => {
    const expense = { payer: "Morgan", payer_user_id: null, paid: false };
    assert.equal(isOwedToChild(expense, morgan), true);
    assert.equal(isOwedToChild({ ...expense, paid: true }, morgan), false);
    assert.equal(isOwedToChild({ ...expense, payer: "Farmor" }, morgan), false);
    assert.equal(isOwedToChild({ ...expense, payer_user_id: "thai" }, morgan), false);
  });
});

test("nobody who shares the child owes what someone else was asked for", () => {
  assert.equal(getAmountInside({ amount: 100 }), 100);
  const amount = getAmountInside({ amount: 100, outside_amount: 33.33 });
  assert.equal(amount, 66.67);
  assert.equal(getAmountInside({ amount: 20, outside_amount: 33.33 }), 0);
  const balances = getBalances(
    [{ userId: "me", name: "Me" }, { userId: "andy", name: "Andy" }],
    [{ amount, paid: false, payerId: "me", share_weights: { me: 33.34, andy: 33.33 } }],
    [],
  );
  assert.equal(getDebts(balances)[0].amount, 33.33);
});

test("a request lapses with the account, not when it is taken back", () => {
  assert.equal(isLapsedPayment({ status: "cancelled", answered_at: null }), true);
  assert.equal(isLapsedPayment({ status: "cancelled", answered_at: "2026-12-27T10:00:00Z" }), false);
  assert.equal(isLapsedPayment({ status: "requested", answered_at: null }), false);
});
