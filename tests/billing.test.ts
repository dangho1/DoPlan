import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  billingErrorKind,
  billingErrorMessageKey,
  billingMessageKeyForKind,
  isProCustomerInfo,
  periodCount,
  periodUnit,
  planCadence,
  proStatusFromCustomerInfo,
  trialText,
} from "../lib/billing";

const activeInfo = (overrides: Record<string, unknown> = {}) => ({
  managementURL: "https://apps.apple.com/account/subscriptions",
  entitlements: {
    active: {
      pro: {
        isActive: true,
        expirationDate: "2099-01-01T00:00:00Z",
        willRenew: true,
        periodType: "NORMAL",
        productIdentifier: "doplan_family_yearly",
        store: "APP_STORE",
        ...overrides,
      },
    },
  },
});

describe("proStatusFromCustomerInfo", () => {
  test("is free with no customer info", () => {
    assert.equal(isProCustomerInfo(null), false);
    assert.deepEqual(proStatusFromCustomerInfo(undefined), {
      active: false,
      inTrial: false,
      expiresAt: null,
      willRenew: false,
      billingIssue: false,
      managementURL: null,
      productIdentifier: null,
      store: null,
    });
  });

  test("reads an active entitlement", () => {
    const status = proStatusFromCustomerInfo(activeInfo());
    assert.equal(status.active, true);
    assert.equal(status.inTrial, false);
    assert.equal(status.willRenew, true);
    assert.equal(status.productIdentifier, "doplan_family_yearly");
    assert.equal(status.managementURL, "https://apps.apple.com/account/subscriptions");
  });

  test("flags trials and billing issues", () => {
    const status = proStatusFromCustomerInfo(
      activeInfo({ periodType: "TRIAL", billingIssueDetectedAt: "2026-01-01T00:00:00Z" }),
    );
    assert.equal(status.inTrial, true);
    assert.equal(status.billingIssue, true);
  });

  test("ignores an expired cached entitlement", () => {
    assert.equal(
      proStatusFromCustomerInfo(activeInfo({ expirationDate: "2020-01-01T00:00:00Z" })).active,
      false,
    );
  });

  test("requires the configured entitlement id", () => {
    assert.equal(isProCustomerInfo(activeInfo(), "other"), false);
  });
});

describe("plan labels", () => {
  test("reads ISO-8601 periods", () => {
    assert.equal(periodUnit("P1M"), "month");
    assert.equal(periodUnit("P1Y"), "year");
    assert.equal(periodUnit("P2W"), "week");
    assert.equal(periodUnit("P7D"), "day");
    assert.equal(periodUnit("nonsense"), null);
    assert.equal(periodCount("P3M"), 3);
    assert.equal(periodCount(null), 1);
  });

  test("maps package types and product periods to a cadence", () => {
    assert.equal(planCadence("ANNUAL"), "yearly");
    assert.equal(planCadence("MONTHLY"), "monthly");
    assert.equal(planCadence("WEEKLY"), "weekly");
    assert.equal(planCadence("CUSTOM", "P1Y"), "yearly");
    assert.equal(planCadence("CUSTOM", "P1M"), "monthly");
    assert.equal(planCadence("CUSTOM", "P1W"), "weekly");
    assert.equal(planCadence("UNKNOWN"), "other");
  });

  test("only advertises a free trial when the intro price is zero", () => {
    const trial = (price: number, periodNumberOfUnits: number, periodUnit: string) =>
      trialText({ price, periodNumberOfUnits, periodUnit });
    assert.deepEqual(trial(0, 3, "DAY"), { key: "paywall.freeDays", count: 3 });
    assert.deepEqual(trial(0, 7, "DAY"), { key: "paywall.freeWeek", count: 1 });
    assert.deepEqual(trial(0, 1, "WEEK"), { key: "paywall.freeWeek", count: 1 });
    assert.deepEqual(trial(0, 1, "MONTH"), { key: "paywall.freeMonth", count: 1 });
    assert.deepEqual(trial(0, 1, "YEAR"), { key: "paywall.freeMonths", count: 12 });
    // Cheaper is not free, and what cannot be told is not promised.
    assert.equal(trial(1, 7, "DAY"), null);
    assert.equal(trial(0, 1, "SOMETHING"), null);
    assert.equal(trialText(null), null);
  });
});

describe("billing errors", () => {
  test("classifies the errors the paywall reacts to", () => {
    assert.equal(billingErrorKind({ code: "PURCHASE_CANCELLED_ERROR" }), "cancelled");
    assert.equal(billingErrorKind({ userCancelled: true }), "cancelled");
    assert.equal(billingErrorKind({ code: "NETWORK_ERROR" }), "network");
    assert.equal(billingErrorKind({ code: "PAYMENT_PENDING_ERROR" }), "pending");
    assert.equal(billingErrorKind({ code: "PRODUCT_ALREADY_PURCHASED_ERROR" }), "alreadyOwned");
    assert.equal(billingErrorKind({ code: "SOMETHING_NEW" }), "unknown");
    assert.equal(billingErrorKind(null), "unknown");
  });

  test("cancellation stays silent and everything else has copy", () => {
    assert.equal(billingErrorMessageKey({ code: "PURCHASE_CANCELLED_ERROR" }), null);
    assert.equal(billingErrorMessageKey({ code: "NETWORK_ERROR" }), "billing.network");
    assert.equal(billingMessageKeyForKind("pending"), "billing.pending");
  });
});
