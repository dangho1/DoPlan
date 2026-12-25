import { AppText } from "@/components/ui";
import { PaymentReceipt } from "@/components/payments/PaymentReceipt";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { splitByPaid } from "@/lib/paymentProof";
import { getPaymentStatus } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";

/** One request to several people, for whoever sent it. Who has paid is one tap away. */
export function GroupPaymentCard({
  payments,
  currency,
  childName,
  onShowAll,
}: {
  payments: ExpenseSettlement[];
  currency: string;
  childName: string;
  onShowAll: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const money = (amount: number) => formatMoney(amount, currency, getLocale());
  const total = payments.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0) / 100;
  const { paid } = splitByPaid(payments);
  const cancelled = payments.every((payment) => getPaymentStatus(payment) === "cancelled");
  const allPaid = paid.length === payments.length;
  const about = [payments[0].note, childName].filter(Boolean).join(" · ");

  return (
    <View style={{ gap: spacing.sm, minWidth: 240 }}>
      <View>
        <AppText variant="caption" tone="secondary">
          {t("payments.youAsk", {
            name: t("payments.people", { count: `${payments.length}` }),
          })}
        </AppText>
        <AppText variant="title">{money(total)}</AppText>
        {about ? <AppText variant="footnote">{about}</AppText> : null}
      </View>
      <PaymentReceipt payment={payments[0]} />
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={onShowAll}
        style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
      >
        <Ionicons
          name={allPaid ? "checkmark-circle" : "people-outline"}
          size={17}
          color={allPaid ? colors.success : colors.primary}
        />
        <AppText variant="footnote" weight="600" tone="primary" style={{ flex: 1 }}>
          {cancelled
            ? t("payments.cancelled")
            : t("payments.paidCount", {
                paid: String(paid.length),
                count: String(payments.length),
              })}
        </AppText>
        <Ionicons name="chevron-forward" size={16} color={colors.primary} />
      </Pressable>
    </View>
  );
}
