import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { currencyForRegion } from "../lib/currency";
import { regionOf } from "../lib/region";
import {
  applyPayments,
  getDebts,
  getExpenseOwner,
  getPaymentStatus,
  isExpenseSettled,
} from "../lib/settleUp";
import { swishNumber, swishUrl } from "../lib/swish";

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
    "https://app.swish.nu/1/p/sw/?sw=0701234567&amt=350.50&cur=SEK&msg=DoPlan%20%C3%85sa",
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

describe("only the one who is owed can say it is paid", () => {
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
