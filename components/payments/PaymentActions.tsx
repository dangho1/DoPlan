import { alertFailed } from "@/lib/alertNotSaved";
import { Button } from "@/components/ui";
import {
  useAnswerPayment,
  type ExpenseSettlement,
  type PaymentAnswer,
} from "@/hooks/queries/useExpenses";
import { SwishNumberSheet } from "@/components/payments/SwishNumberSheet";
import { getCountry } from "@/lib/country";
import { usesSwish } from "@/lib/paymentMethod";
import { useEnsurePro } from "@/hooks/useEnsurePro";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { payWithSwish } from "@/lib/payWithSwish";
import { getPaymentStatus } from "@/lib/settleUp";
import { swishNumber } from "@/lib/swish";
import React, { useState } from "react";
import { Alert, View } from "react-native";

/** What this user can answer about a payment: the same buttons wherever it shows. */
export function PaymentActions({
  payment,
  userId,
  currency,
  otherName,
  show,
}: {
  payment: ExpenseSettlement;
  userId: string | undefined;
  currency: string;
  otherName: string;
  /** For a request to several people, which is taken back for all of them at once. */
  show?: "received" | "cancel";
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const answerPayment = useAnswerPayment();
  const ensurePro = useEnsurePro();
  const [askNumber, setAskNumber] = useState(false);

  const answer = (value: PaymentAnswer) =>
    answerPayment.mutate(
      { id: payment.id, answer: value },
      { onError: () => alertFailed(t("payments.answerFailed")) },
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
        <Button
          label={t("payments.notReceived")}
          size="sm"
          variant="ghost"
          style={{ alignSelf: "flex-start" }}
          disabled={answerPayment.isPending}
          onPress={() =>
            Alert.alert(
              t("payments.notReceivedTitle"),
              t("payments.notReceivedBody", { name: otherName }),
              [
                { text: t("common.cancel"), style: "cancel" },
                { text: t("payments.notReceived"), onPress: () => answer("not_received") },
              ],
            )
          }
        />
      );
    }
    return status === "requested" ? (
      <View style={row}>
        {show === "received" ? null : button(t("payments.cancel"), "cancelled")}
        {show === "cancel" ? null : button(t("payments.received"), "received")}
      </View>
    ) : null;
  }

  if (payment.from_user_id !== userId || (status !== "requested" && status !== "declined")) {
    return null;
  }
  const canSwish = usesSwish(getCountry()) && currency === "SEK";
  const number = swishNumber(payment.swish_number, true);
  const sum = formatMoney(payment.amount, currency, getLocale());
  const openSwish = (to: string) =>
    void payWithSwish(
      payment.from_user_id,
      { number: to, amount: payment.amount, message: payment.note || "DoPlan", name: otherName, sum },
      { paymentIds: [payment.id] },
    );
  return (
    <View style={{ gap: spacing.sm }}>
      {canSwish ? (
        <Button
          label={t("expenses.swish")}
          size="sm"
          disabled={answerPayment.isPending}
          onPress={() => {
            if (!ensurePro("swish")) return;
            if (number) openSwish(number);
            else setAskNumber(true);
          }}
        />
      ) : null}
      {askNumber ? (
        <SwishNumberSheet
          visible
          onClose={() => setAskNumber(false)}
          name={otherName}
          sum={sum}
          onPay={openSwish}
        />
      ) : null}
      <View style={row}>
        {status === "requested" ? button(t("payments.refuse"), "refused") : null}
        {button(t("payments.havePaid"), "paid", !canSwish)}
      </View>
    </View>
  );
}
