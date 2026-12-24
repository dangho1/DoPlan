import { AppText } from "@/components/ui";
import { PaymentActions } from "@/components/payments/PaymentActions";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getPaymentStatus } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

/** A payment request inside a chat. It changes as the two answer it. */
export function PaymentCard({
  payment,
  userId,
  currency,
  childName,
  otherName,
}: {
  payment: ExpenseSettlement;
  userId: string | undefined;
  currency: string;
  childName: string;
  otherName: string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const status = getPaymentStatus(payment);
  const mine = payment.to_user_id === userId;
  const [icon, color] =
    status === "confirmed"
      ? (["checkmark-circle", colors.success] as const)
      : status === "requested" || status === "pending"
        ? (["time-outline", colors.inkSecondary] as const)
        : (["close-circle", colors.danger] as const);

  return (
    <View style={{ gap: spacing.sm, minWidth: 220 }}>
      <View>
        <AppText variant="caption" tone="secondary">
          {t(mine ? "payments.youAsk" : "payments.asksYou", { name: otherName })}
        </AppText>
        <AppText variant="title">{formatMoney(payment.amount, currency, getLocale())}</AppText>
        {payment.note || childName ? (
          <AppText variant="footnote">
            {[payment.note, childName].filter(Boolean).join(" · ")}
          </AppText>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name={icon} size={15} color={color} />
        <AppText variant="caption" style={{ color, flexShrink: 1 }}>
          {status === "pending"
            ? t(mine ? "payments.saysPaid" : "payments.waitingConfirm", { name: otherName })
            : t(`payments.${status}`)}
        </AppText>
      </View>
      <PaymentActions
        payment={payment}
        userId={userId}
        currency={currency}
        otherName={otherName}
      />
    </View>
  );
}
