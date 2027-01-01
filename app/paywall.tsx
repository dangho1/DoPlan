import { Paywall } from "@/components/billing/Paywall";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";

export default function PaywallScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  return (
    <Paywall
      reason={reason}
      onClose={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/settings"))}
    />
  );
}
