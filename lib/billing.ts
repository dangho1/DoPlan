/**
 * Subscription helpers that do not touch the native RevenueCat SDK.
 *
 * Keeping the expensive/awkward parts (entitlement shape, period labels,
 * error mapping) pure means they can be unit tested in `node:test` without a
 * simulator, and the paywall never has to know RevenueCat's object model.
 */
import type { TranslationKey } from "./i18n";

/** Entitlement configured in the RevenueCat dashboard. Keep in sync there. */
export const PRO_ENTITLEMENT_ID = "pro";

/** Prefix for the App Store / Play products (see docs/billing.md). */
export const PRO_PRODUCT_PREFIX = "doplan_family";

export type ProStatus = {
  active: boolean;
  inTrial: boolean;
  expiresAt: string | null;
  willRenew: boolean;
  billingIssue: boolean;
  managementURL: string | null;
  productIdentifier: string | null;
  store: string | null;
};

/**
 * The subset of RevenueCat's `CustomerInfo` we read. Structural typing keeps
 * this file importable from tests (and from the Expo Go preview build, where
 * the native module is mocked).
 */
export type EntitlementLike = {
  isActive: boolean;
  expirationDate: string | null;
  willRenew?: boolean;
  billingIssueDetectedAt?: string | null;
  periodType?: string;
  productIdentifier?: string | null;
  store?: string | null;
};

export type CustomerInfoLike = {
  entitlements: { active: Record<string, EntitlementLike | undefined> };
  managementURL?: string | null;
};

export const EMPTY_PRO_STATUS: ProStatus = {
  active: false,
  inTrial: false,
  expiresAt: null,
  willRenew: false,
  billingIssue: false,
  managementURL: null,
  productIdentifier: null,
  store: null,
};

export function proStatusFromCustomerInfo(
  customerInfo: CustomerInfoLike | null | undefined,
  entitlementId: string = PRO_ENTITLEMENT_ID,
): ProStatus {
  if (!customerInfo) return EMPTY_PRO_STATUS;

  const entitlement = customerInfo.entitlements?.active?.[entitlementId];
  if (!entitlement) return EMPTY_PRO_STATUS;

  return {
    // `entitlements.active` is already filtered by RevenueCat, but a stale
    // cached object can carry an expired date; treat that as free.
    active: entitlement.isActive === true && !isExpired(entitlement.expirationDate),
    inTrial: entitlement.periodType === "TRIAL",
    expiresAt: entitlement.expirationDate ?? null,
    willRenew: entitlement.willRenew ?? false,
    billingIssue: !!entitlement.billingIssueDetectedAt,
    managementURL: customerInfo.managementURL ?? null,
    productIdentifier: entitlement.productIdentifier ?? null,
    store: entitlement.store ?? null,
  };
}

export function isProCustomerInfo(
  customerInfo: CustomerInfoLike | null | undefined,
  entitlementId: string = PRO_ENTITLEMENT_ID,
): boolean {
  return proStatusFromCustomerInfo(customerInfo, entitlementId).active;
}

function isExpired(date: string | null | undefined): boolean {
  if (!date) return false;
  const timestamp = Date.parse(date);
  return Number.isFinite(timestamp) && timestamp <= Date.now();
}

/** ISO-8601 duration from a store product ("P1M", "P1Y", "P2W"). */
export function periodUnit(
  iso: string | null | undefined,
): "day" | "week" | "month" | "year" | null {
  if (!iso) return null;
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/i.exec(iso.trim());
  if (!match) return null;
  if (match[1]) return "year";
  if (match[2]) return "month";
  if (match[3]) return "week";
  if (match[4]) return "day";
  return null;
}

/** Number of units in an ISO-8601 duration, e.g. "P1Y" -> 1. */
export function periodCount(iso: string | null | undefined): number {
  if (!iso) return 1;
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/i.exec(iso.trim());
  if (!match) return 1;
  const value = Number(match[1] ?? match[2] ?? match[3] ?? match[4] ?? 1);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export type PlanCadence = "monthly" | "yearly" | "weekly" | "other";

export function planCadence(
  packageType: string | number | null | undefined,
  subscriptionPeriod?: string | null,
): PlanCadence {
  const type = String(packageType ?? "").toUpperCase();
  if (type === "ANNUAL" || type === "YEARLY" || type === "SIX_MONTH" || type === "THREE_MONTH" || type === "TWO_MONTH") {
    return "yearly";
  }
  if (type === "MONTHLY") return "monthly";
  if (type === "WEEKLY") return "weekly";

  switch (periodUnit(subscriptionPeriod)) {
    case "year":
      return "yearly";
    case "month":
      // Two/three/six-month packages are still billed per month-ish; the
      // paywall shows the store's own price string, so "monthly" is fine.
      return "monthly";
    case "week":
      return "weekly";
    default:
      return "other";
  }
}

const TRIAL_TEXT = {
  day: ["paywall.freeDay", "paywall.freeDays"],
  week: ["paywall.freeWeek", "paywall.freeWeeks"],
  month: ["paywall.freeMonth", "paywall.freeMonths"],
} as const satisfies Record<string, readonly [TranslationKey, TranslationKey]>;

export function perLabel(
  cadence: PlanCadence,
): "paywall.perYear" | "paywall.perMonth" | "paywall.perWeek" {
  if (cadence === "yearly") return "paywall.perYear";
  if (cadence === "weekly") return "paywall.perWeek";
  return "paywall.perMonth";
}

/**
 * How long a free trial is, as a text to translate. `null` when the product has
 * none (a trial is an intro price of zero), so the paywall never promises one.
 */
export function trialText(
  introPrice: { price: number; periodNumberOfUnits: number; periodUnit: string } | null | undefined,
): { key: TranslationKey; count: number } | null {
  if (!introPrice || introPrice.price !== 0) return null;
  const count = Math.max(1, introPrice.periodNumberOfUnits || 1);
  const unit = introPrice.periodUnit?.toLowerCase();
  // The store can say a week either way.
  if (unit === "day" && count === 7) return { key: TRIAL_TEXT.week[0], count: 1 };
  if (unit === "year") return { key: TRIAL_TEXT.month[1], count: count * 12 };
  if (unit !== "day" && unit !== "week" && unit !== "month") return null;
  return { key: TRIAL_TEXT[unit][count === 1 ? 0 : 1], count };
}

export type BillingErrorKind =
  | "cancelled"
  | "network"
  | "pending"
  | "alreadyOwned"
  | "notAllowed"
  | "store"
  | "unknown";

/**
 * RevenueCat rejects with `{ code }` from PURCHASES_ERROR_CODE. We only need a
 * handful of distinctions; everything else is a generic "try again" so the UI
 * never leaks SDK internals.
 */
export function billingErrorKind(error: unknown): BillingErrorKind {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const userCancelled =
    typeof error === "object" &&
    error !== null &&
    "userCancelled" in error &&
    (error as { userCancelled?: unknown }).userCancelled === true;

  if (code === "PURCHASE_CANCELLED_ERROR" || userCancelled) return "cancelled";
  if (code === "NETWORK_ERROR" || code === "OFFLINE_CONNECTION_ERROR") return "network";
  if (code === "PAYMENT_PENDING_ERROR") return "pending";
  if (code === "PRODUCT_ALREADY_PURCHASED_ERROR") return "alreadyOwned";
  if (
    code === "PURCHASE_NOT_ALLOWED_ERROR" ||
    code === "CONFIGURATION_ERROR" ||
    code === "STORE_PROBLEM_ERROR"
  ) {
    return "notAllowed";
  }
  if (
    code === "PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR" ||
    code === "PRODUCT_REQUEST_TIMED_OUT_ERROR" ||
    code === "STORE_PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR"
  ) {
    return "store";
  }
  return "unknown";
}

/** Turns a RevenueCat error into the text key the paywall can show. */
export function billingErrorMessageKey(error: unknown): TranslationKey | null {
  return billingMessageKeyForKind(billingErrorKind(error));
}

const BILLING_MESSAGE_KEYS: Record<BillingErrorKind, TranslationKey | null> = {
  cancelled: null,
  network: "billing.network",
  pending: "billing.pending",
  alreadyOwned: "billing.alreadyOwned",
  notAllowed: "billing.notAllowed",
  store: "billing.store",
  unknown: "billing.unknown",
};

/** Same messages, for the already-classified result returned by the provider. */
export function billingMessageKeyForKind(kind: BillingErrorKind): TranslationKey | null {
  return BILLING_MESSAGE_KEYS[kind];
}
