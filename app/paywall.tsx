import { goBack } from "@/lib/goBack";
import { Paywall } from "@/components/billing/Paywall";
import { useLocalSearchParams } from "expo-router";
import React from "react";

export default function PaywallScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  return (
    <Paywall
      reason={reason}
      onClose={() => goBack("/(tabs)/settings")}
    />
  );
}
