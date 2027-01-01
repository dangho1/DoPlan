import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Linking } from "react-native";
import type { CustomerInfo, PurchasesOffering, PurchasesPackage } from "react-native-purchases";
import {
  billingErrorMessageKey,
  billingErrorKind,
  isProCustomerInfo,
  proStatusFromCustomerInfo,
  type BillingErrorKind,
  type ProStatus,
} from "./billing";
import { env } from "./env";
import {
  billingConfigured,
  billingManagementUrl,
  fetchBillingCustomerInfo,
  fetchBillingOfferings,
  pickOffering,
  purchaseBillingPackage,
  restoreBillingPurchases,
  subscribeToCustomerInfo,
  syncBillingUser,
} from "./purchases";
import { isOffline } from "./network";
import { supabase } from "./supabase";

/**
 * RevenueCat is the source of truth for the payer; Supabase is the source of
 * truth for the family. `family_pro_status()` tells a guardian whether anyone
 * they share a child with has Pro, so one purchase covers both households.
 *
 * The client writes its own entitlement through `sync_family_subscription` as
 * an interim measure until the RevenueCat webhook is deployed (see
 * docs/billing.md). The webhook rows always win.
 */

export type FamilyProStatus = {
  active: boolean;
  source: "self" | "family" | null;
  covered_by: string | null;
  covered_by_name: string | null;
  expires_at: string | null;
  status: string | null;
};

const familyKey = (userId: string) => `doplan-family-pro-${userId}`;

export type PurchaseResult =
  | { ok: true; /** True when the entitlement is active after the call. */ entitled?: boolean; restored?: boolean }
  | { ok: false; cancelled?: boolean; error?: BillingErrorKind | "unavailable" };

type SubscriptionContextValue = {
  isLoading: boolean;
  /** True when this user, or a guardian they share a child with, has Pro. */
  isPro: boolean;
  /** Pro bought by this exact account (not inherited from a co-parent). */
  isOwnPro: boolean;
  proStatus: ProStatus;
  /** Whether the store has answered. Before that, `proStatus` says nothing. */
  isStatusKnown: boolean;
  /** Display name of the paying co-parent when Pro is shared with this user. */
  coveredBy: string | null;
  expiresAt: string | null;
  offering: PurchasesOffering | null;
  packages: PurchasesPackage[];
  /** False when no RevenueCat key is configured (Expo Go, web, CI). */
  canPurchase: boolean;
  billingConfigured: boolean;
  purchase: (packageToBuy: PurchasesPackage) => Promise<PurchaseResult>;
  restore: () => Promise<PurchaseResult>;
  refresh: () => Promise<void>;
  manage: () => Promise<void>;
};

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

const EMPTY_FAMILY: FamilyProStatus = {
  active: false,
  source: null,
  covered_by: null,
  covered_by_name: null,
  expires_at: null,
  status: null,
};

type RpcResponse<T> = { data: T | null; error: { message?: string; code?: string } | null };

/**
 * The generated `database.types.ts` predates these RPCs. Once
 * `supabase/family_subscriptions.sql` is applied and `npm run codegen` runs,
 * this cast can be dropped.
 */
const callRpc = <T,>(fn: string, params?: Record<string, unknown>) =>
  (
    supabase.rpc as unknown as (
      name: string,
      args?: Record<string, unknown>,
    ) => Promise<RpcResponse<T>>
  )(fn, params);

export function SubscriptionProvider({
  userId,
  children,
}: {
  userId: string | null;
  children: React.ReactNode;
}) {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [family, setFamily] = useState<FamilyProStatus>(EMPTY_FAMILY);
  const [isLoading, setIsLoading] = useState(true);
  const syncedSignature = useRef<string>("");
  const warnedMissingRpc = useRef(false);

  const loadFamily = useCallback(async () => {
    try {
      const { data, error } = await callRpc<FamilyProStatus>("family_pro_status");
      if (error) {
        if (__DEV__ && !warnedMissingRpc.current) {
          warnedMissingRpc.current = true;
          console.warn(
            "[billing] family_pro_status() is unavailable. Run supabase/family_subscriptions.sql to enable shared family Pro.",
            error.message ?? error.code,
          );
        }
        if (userId && isOffline()) {
          // Pro has not gone away because the internet has.
          const stored = await AsyncStorage.getItem(familyKey(userId));
          const last = stored ? (JSON.parse(stored) as FamilyProStatus) : null;
          if (last && (!last.expires_at || new Date(last.expires_at) > new Date())) setFamily(last);
        }
        return;
      }
      if (!data) return;
      setFamily({ ...EMPTY_FAMILY, ...data });
      if (userId) {
        await AsyncStorage.setItem(
          familyKey(userId),
          JSON.stringify({ ...EMPTY_FAMILY, ...data }),
        );
      }
    } catch (error) {
      if (__DEV__) console.warn("[billing] could not load family Pro status", error);
    }
  }, [userId]);

  const loadOffering = useCallback(async () => {
    if (!billingConfigured) return;
    try {
      const offerings = await fetchBillingOfferings();
      setOffering(pickOffering(offerings));
    } catch (error) {
      if (__DEV__) console.warn("[billing] could not load offerings", error);
    }
  }, []);

  const syncEntitlement = useCallback(
    async (info: CustomerInfo) => {
      if (!billingConfigured || !userId) return;

      const status = proStatusFromCustomerInfo(info);
      const signature = [
        status.active ? "1" : "0",
        status.inTrial ? "1" : "0",
        status.expiresAt ?? "",
        status.productIdentifier ?? "",
      ].join("|");

      if (syncedSignature.current === signature) return;
      syncedSignature.current = signature;

      const { error } = await callRpc<void>("sync_family_subscription", {
        p_active: status.active,
        p_expires_at: status.expiresAt,
        p_product_id: status.productIdentifier,
        p_store: status.store === "PLAY_STORE" ? "play_store" : "app_store",
        p_in_trial: status.inTrial,
      });

      if (error) {
        if (__DEV__) {
          console.warn("[billing] could not sync entitlement to Supabase", error.message);
        }
        return;
      }

      // The co-parent's app reads this row, so refresh it immediately.
      await loadFamily();
    },
    [userId, loadFamily],
  );

  // Initial load: identify the RevenueCat customer, then fetch customer info,
  // offering and family coverage.
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    syncedSignature.current = "";

    const load = async () => {
      if (!userId) {
        // Signed out: never show the previous account's Pro.
        setCustomerInfo(null);
        setFamily(EMPTY_FAMILY);
      }

      const tasks: Promise<unknown>[] = [loadFamily()];

      if (billingConfigured && userId) {
        // Resolve the identity before asking for customer info; otherwise the
        // first fetch can return the anonymous customer from the last launch.
        await syncBillingUser(userId);

        tasks.push(
          fetchBillingCustomerInfo()
            .then((info) => {
              if (active) setCustomerInfo(info);
            })
            .catch((error) => {
              if (__DEV__) console.warn("[billing] could not load customer info", error);
            }),
        );
        tasks.push(loadOffering());
      }

      await Promise.allSettled(tasks);
      if (active) setIsLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [userId, loadFamily, loadOffering]);

  // RevenueCat updates arrive while the app is open; re-read the family row on
  // foreground too, so a co-parent sees a purchase the payer made meanwhile.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void loadFamily();
    });
    return () => subscription.remove();
  }, [loadFamily]);

  // Purchases, renewals and refunds arrive through this listener while the app
  // is open; each update is mirrored to Supabase for the rest of the family.
  useEffect(() => {
    if (!billingConfigured) return;

    return subscribeToCustomerInfo((info) => {
      setCustomerInfo(info);
      void syncEntitlement(info);
    });
  }, [syncEntitlement]);

  // Mirror the current entitlement on load and whenever the account changes.
  useEffect(() => {
    if (!customerInfo) return;
    void syncEntitlement(customerInfo);
  }, [customerInfo, syncEntitlement]);

  const refresh = useCallback(async () => {
    await Promise.allSettled([
      loadFamily(),
      billingConfigured && userId
        ? fetchBillingCustomerInfo()
            .then(setCustomerInfo)
            .catch(() => undefined)
        : Promise.resolve(),
      loadOffering(),
    ]);
  }, [loadFamily, loadOffering, userId]);

  const purchase = useCallback(
    async (packageToBuy: PurchasesPackage): Promise<PurchaseResult> => {
      if (!billingConfigured) return { ok: false, error: "unavailable" };

      try {
        const info = await purchaseBillingPackage(packageToBuy);
        setCustomerInfo(info);
        await syncEntitlement(info);
        return { ok: true, entitled: isProCustomerInfo(info) };
      } catch (error) {
        const kind = billingErrorKind(error);
        if (kind === "cancelled") return { ok: false, cancelled: true };
        return { ok: false, error: kind };
      }
    },
    [syncEntitlement],
  );

  const restore = useCallback(async (): Promise<PurchaseResult> => {
    if (!billingConfigured) return { ok: false, error: "unavailable" };

    try {
      const info = await restoreBillingPurchases();
      setCustomerInfo(info);
      await syncEntitlement(info);
      const active = isProCustomerInfo(info);
      return { ok: true, restored: active, entitled: active };
    } catch (error) {
      const kind = billingErrorKind(error);
      if (kind === "cancelled") return { ok: false, cancelled: true };
      return { ok: false, error: kind };
    }
  }, [syncEntitlement]);

  const manage = useCallback(async () => {
    await Linking.openURL(billingManagementUrl(customerInfo?.managementURL ?? null));
  }, [customerInfo]);

  const proStatus = useMemo(
    () => proStatusFromCustomerInfo(customerInfo),
    [customerInfo],
  );

  const devUnlock = __DEV__ && env.billingDevUnlock;
  const isOwnPro = proStatus.active;
  // Never lock a feature when there is no way to unlock it: a build without
  // RevenueCat keys (Expo Go, web, a misconfigured EAS profile) keeps Pro
  // features open. Configured builds enforce the plan normally.
  const isPro = !billingConfigured || devUnlock || isOwnPro || family.active;

  const coveredBy =
    !isOwnPro && family.active && family.source === "family"
      ? (family.covered_by_name ?? "your co-parent")
      : null;

  const packages = useMemo(
    () => offering?.availablePackages ?? [],
    [offering],
  );

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      isLoading,
      isPro,
      isOwnPro,
      proStatus,
      isStatusKnown: customerInfo !== null,
      coveredBy,
      expiresAt: proStatus.expiresAt ?? (family.active ? family.expires_at : null),
      offering,
      packages,
      canPurchase: billingConfigured && packages.length > 0,
      billingConfigured,
      purchase,
      restore,
      refresh,
      manage,
    }),
    [
      isLoading,
      isPro,
      isOwnPro,
      proStatus,
      customerInfo,
      coveredBy,
      family,
      offering,
      packages,
      purchase,
      restore,
      refresh,
      manage,
    ],
  );

  return (
    <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>
  );
}

export function useSubscription(): SubscriptionContextValue {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error("useSubscription must be used inside SubscriptionProvider");
  }
  return context;
}

/** Re-exported so the paywall can show the same friendly error text. */
export { billingErrorMessageKey };
