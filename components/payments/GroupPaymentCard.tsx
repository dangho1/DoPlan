import { AppText } from "@/components/ui";
import { PaymentActions } from "@/components/payments/PaymentActions";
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

/**
 * One request to several people, for whoever sent it: how many have paid, and
 * whoever waits for an answer. The rest is one tap away.
 */
export function GroupPaymentCard({
  payments,
  userId,
  currency,
  childName,
  nameOf,
  onShowAll,
}: {
  payments: ExpenseSettlement[];
  userId: string | undefined;
  currency: string;
  childName: string;
  nameOf: (userId: string) => string;
  onShowAll: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const money = (amount: number) => formatMoney(amount, currency, getLocale());
  const total = payments.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0) / 100;
  const { paid } = splitByPaid(payments);
  const toAnswer = payments.filter((payment) => getPaymentStatus(payment) === "pending");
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
      {toAnswer.map((payment) => {
        const name = nameOf(payment.from_user_id);
        return (
          <View
            key={payment.id}
            style={{
              gap: spacing.sm,
              paddingTop: spacing.sm,
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <View>
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <AppText variant="footnote" weight="600" numberOfLines={1} style={{ flex: 1 }}>
                  {name}
                </AppText>
                <AppText variant="footnote" weight="600">
                  {money(payment.amount)}
                </AppText>
              </View>
              <AppText variant="caption">{t("payments.gotTitle")}</AppText>
            </View>
            <PaymentActions
              payment={payment}
              userId={userId}
              currency={currency}
              otherName={name}
              show="received"
            />
          </View>
        );
      })}
    </View>
  );
}
