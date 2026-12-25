import { AppText } from "@/components/ui";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { PaymentReceipt } from "@/components/payments/PaymentReceipt";
import { paymentStatusLook } from "@/components/payments/PaymentCard";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getPaymentStatus } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

/** One request to several people, for whoever sent it: who has paid and who has not. */
export function GroupPaymentCard({
  payments,
  userId,
  currency,
  childName,
  nameOf,
}: {
  payments: ExpenseSettlement[];
  userId: string | undefined;
  currency: string;
  childName: string;
  nameOf: (userId: string) => string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const money = (amount: number) => formatMoney(amount, currency, getLocale());
  const total = payments.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0) / 100;
  const waiting = payments.find((payment) => getPaymentStatus(payment) === "requested");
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
      {payments.map((payment) => {
        const status = getPaymentStatus(payment);
        const { icon, color } = paymentStatusLook(status, colors);
        const name = nameOf(payment.from_user_id);
        return (
          <View
            key={payment.id}
            style={{
              gap: spacing.xs,
              paddingTop: spacing.sm,
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <AppText variant="footnote" weight="600" numberOfLines={1} style={{ flex: 1 }}>
                {name}
              </AppText>
              <AppText variant="footnote" weight="600">
                {money(payment.amount)}
              </AppText>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name={icon} size={15} color={color} />
              <AppText variant="caption" style={{ color, flexShrink: 1 }}>
                {status === "pending" ? t("payments.saysPaid", { name }) : t(`payments.${status}`)}
              </AppText>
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
      {waiting ? (
        <PaymentActions
          payment={waiting}
          userId={userId}
          currency={currency}
          otherName={nameOf(waiting.from_user_id)}
          show="cancel"
        />
      ) : null}
    </View>
  );
}
