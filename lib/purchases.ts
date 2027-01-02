/**
 * Thin wrapper around RevenueCat's native SDK.
 *
 * Everything here is defensive: the app must run before the store products
 * exist, in Expo Go, on web, and in CI with no RevenueCat keys. In those cases
 * `billingConfigured` is false and the UI falls back to the free plan.
 */
import { Platform } from "react-native";
import Purchases, {
  LOG_LEVEL,
  type CustomerInfo,
  type PurchasesOffering,
  type PurchasesOfferings,
  type PurchasesPackage,
} from "react-native-purchases";
import { env } from "./env";

const apiKey = Platform.select({
  ios: env.revenueCatIosKey,
  android: env.revenueCatAndroidKey,
  default: "",
});

/**
 * RevenueCat cannot add value on the web build (no store, no products), so it
 * stays off there instead of throwing.
 */
export const billingConfigured = Platform.OS !== "web" && !!apiKey;

const REVENUECAT_IOS_MANAGE_URL = "https://apps.apple.com/account/subscriptions";
const REVENUECAT_ANDROID_MANAGE_URL = "https://play.google.com/store/account/subscriptions";

let configured = false;
let currentBillingUserId: string | null = null;
let listenerRegistered = false;

const customerInfoListeners = new Set<(info: CustomerInfo) => void>();

function warn(message: string, error?: unknown) {
  if (__DEV__) console.warn(`[billing] ${message}`, error ?? "");
}

/**
 * Configure once per process. Later sign-ins go through `syncBillingUser` so
 * RevenueCat can merge the anonymous customer with the Supabase user id.
 */
export function configureBilling(): boolean {
  if (!billingConfigured || configured) return billingConfigured;

  try {
    if (__DEV__) void Purchases.setLogLevel(LOG_LEVEL.DEBUG);

    Purchases.configure({
      apiKey: apiKey as string,
      // RevenueCat recommends configuring anonymously and calling logIn once
      // the account is known; that keeps purchases made before sign-in.
      appUserID: null,
    });

    configured = true;
    currentBillingUserId = null;
    ensureCustomerInfoListener();
    return true;
  } catch (error) {
    warn("configure failed", error);
    return false;
  }
}

/** Attach the Supabase user id to RevenueCat, or detach it on sign-out. */
export async function syncBillingUser(userId: string | null): Promise<void> {
  if (!configureBilling()) return;
  if (userId === currentBillingUserId) return;

  try {
    if (userId) {
      await Purchases.logIn(userId);
    } else {
      await Purchases.logOut();
    }
    currentBillingUserId = userId;
  } catch (error) {
    // A failed log-in must not block the app; the customer stays anonymous and
    // the next foreground/auth change retries.
    warn(`logIn/logOut failed for ${userId ?? "anonymous"}`, error);
  }
}

export function ensureCustomerInfoListener(): void {
  if (!billingConfigured || listenerRegistered) return;

  try {
    Purchases.addCustomerInfoUpdateListener((info) => {
      customerInfoListeners.forEach((listener) => {
        try {
          listener(info);
        } catch (error) {
          warn("customer info listener threw", error);
        }
      });
    });
    listenerRegistered = true;
  } catch (error) {
    warn("could not register customer info listener", error);
  }
}

export function subscribeToCustomerInfo(
  listener: (info: CustomerInfo) => void,
): () => void {
  customerInfoListeners.add(listener);
  ensureCustomerInfoListener();
  return () => {
    customerInfoListeners.delete(listener);
  };
}

export async function fetchBillingCustomerInfo(): Promise<CustomerInfo> {
  return Purchases.getCustomerInfo();
}

export async function fetchBillingOfferings(): Promise<PurchasesOfferings> {
  return Purchases.getOfferings();
}

/** The current offering, or the first configured one as a fallback. */
export function pickOffering(
  offerings: PurchasesOfferings | null | undefined,
): PurchasesOffering | null {
  if (!offerings) return null;
  if (offerings.current) return offerings.current;
  const all = Object.values(offerings.all ?? {});
  return all.length > 0 ? all[0] : null;
}

/**
 * The products whose free trial this person can have. Apple's product says that
 * there is a trial also to somebody who has used it, and who then pays at once.
 * Unknown counts as no. Google only lists the offers that somebody can have.
 */
export async function fetchTrialProductIds(productIds: string[]): Promise<string[]> {
  if (Platform.OS !== "ios") return productIds;
  const answers = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
  return productIds.filter(
    (id) =>
      answers[id]?.status ===
      Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE,
  );
}

export async function purchaseBillingPackage(
  packageToBuy: PurchasesPackage,
): Promise<CustomerInfo> {
  const { customerInfo } = await Purchases.purchasePackage(packageToBuy);
  return customerInfo;
}

export async function restoreBillingPurchases(): Promise<CustomerInfo> {
  return Purchases.restorePurchases();
}

export function billingManagementUrl(managementURL: string | null): string {
  if (managementURL) return managementURL;
  return Platform.OS === "android"
    ? REVENUECAT_ANDROID_MANAGE_URL
    : REVENUECAT_IOS_MANAGE_URL;
}
