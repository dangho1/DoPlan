import { Button } from "@/components/ui";
import {
  useAnswerPayment,
  type ExpenseSettlement,
  type PaymentAnswer,
} from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { payWithSwish } from "@/lib/payWithSwish";
import { getPaymentStatus } from "@/lib/settleUp";
import { swishNumber } from "@/lib/swish";
import React from "react";
import { Alert, View } from "react-native";

/** What this user can answer about a payment: the same buttons wherever it shows. */
export function PaymentActions({
  payment,
  userId,
  currency,
  otherName,
}: {
  payment: ExpenseSettlement;
  userId: string | undefined;
  currency: string;
  otherName: string;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const answerPayment = useAnswerPayment();

  const answer = (value: PaymentAnswer) =>
    answerPayment.mutate(
      { id: payment.id, answer: value },
      { onError: () => Alert.alert(t("payments.answerFailed"), t("common.tryAgain")) },
    );
  const button = (label: string, value: PaymentAnswer, primary = false) => (
    <Button
      label={label}
      size="sm"
      variant={primary ? "primary" : "secondary"}
      style={{ flex: 1 }}
      disabled={answerPayment.isPending}
      onPress={() => answer(value)}
    />
  );
  const row = { flexDirection: "row", gap: spacing.sm } as const;
  const status = getPaymentStatus(payment);

  if (payment.to_user_id === userId) {
    if (status === "pending") {
      return (
        <View style={row}>
          {button(t("payments.notReceived"), "not_received")}
          {button(t("payments.received"), "received", true)}
        </View>
      );
    }
    return status === "requested" ? (
      <View style={row}>
        {button(t("payments.cancel"), "cancelled")}
        {button(t("payments.received"), "received")}
      </View>
    ) : null;
  }

  if (payment.from_user_id !== userId || (status !== "requested" && status !== "declined")) {
    return null;
  }
  // Already checked by whoever asked, so the country of this phone does not matter.
  const number = currency === "SEK" ? swishNumber(payment.swish_number, true) : null;
  return (
    <View style={{ gap: spacing.sm }}>
      {number ? (
        <Button
          label={t("expenses.swish")}
          size="sm"
          disabled={answerPayment.isPending}
          onPress={() =>
            void payWithSwish(
              {
                number,
                amount: payment.amount,
                message: payment.note || "DoPlan",
                name: otherName,
                sum: formatMoney(payment.amount, currency, getLocale()),
              },
              () => answer("paid"),
            )
          }
        />
      ) : null}
      <View style={row}>
        {status === "requested" ? button(t("payments.refuse"), "refused") : null}
        {button(t("payments.havePaid"), "paid", !number)}
      </View>
    </View>
  );
}
