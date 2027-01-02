import { Paywall } from "@/components/billing/Paywall";
import { closeOverSheet, showOverSheet } from "@/lib/overSheet";
import type { ProReason } from "@/lib/proReasons";
import { useSubscription } from "@/lib/subscription";
import { useRouter } from "expo-router";

/** Opens the paywall, on top of the sheet that is open, if any. */
export function useOpenPaywall() {
  const router = useRouter();
  return (reason?: ProReason) => {
    if (showOverSheet(<Paywall reason={reason} onClose={closeOverSheet} />)) return;
    router.push({ pathname: "/paywall", params: reason ? { reason } : {} });
  };
}

/** For what only Pro can do: true when it can go ahead, and otherwise the paywall opens. */
export function useEnsurePro() {
  const openPaywall = useOpenPaywall();
  const { isPro, isLoading } = useSubscription();

  return (reason: ProReason): boolean => {
    if (isPro) return true;
    if (!isLoading) openPaywall(reason);
    return false;
  };
}
