import { AppText, Button } from "@/components/ui";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { PaymentReceipt } from "@/components/payments/PaymentReceipt";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import type { ThemeColors } from "@/constants/theme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { sendPaymentProof } from "@/lib/sendPaymentProof";
import { getPaymentStatus, type PaymentStatus } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, View } from "react-native";

/** The icon and colour that go with where a payment stands. */
export const paymentStatusLook = (status: PaymentStatus, colors: ThemeColors) =>
  status === "confirmed"
    ? ({ icon: "checkmark-circle", color: colors.success } as const)
    : status === "requested" || status === "pending"
      ? ({ icon: "time-outline", color: colors.inkSecondary } as const)
      : ({ icon: "close-circle", color: colors.danger } as const);

/** A payment request inside a chat. It changes as the two answer it. */
export function PaymentCard({
  payment,
  userId,
  currency,
  childName,
  otherName,
  hasProof,
}: {
  payment: ExpenseSettlement;
  userId: string | undefined;
  currency: string;
  childName: string;
  otherName: string;
  /** The payer has already answered with a picture of the payment. */
  hasProof: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const status = getPaymentStatus(payment);
  const mine = payment.to_user_id === userId;
  const { icon, color } = paymentStatusLook(status, colors);
  const [sending, setSending] = useState(false);
  // Until the receiver has got the money, a picture can help.
  const offersProof =
    payment.from_user_id === userId &&
    !!payment.conversation_id &&
    !hasProof &&
    (status === "pending" || status === "declined");
  const addProof = async () => {
    if (!userId) return;
    setSending(true);
    try {
      await sendPaymentProof(userId, payment.id);
    } catch {
      Alert.alert(t("payments.proofFailed"), t("common.tryAgain"));
    } finally {
      setSending(false);
    }
  };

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
      <PaymentReceipt payment={payment} />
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
      {offersProof ? (
        <Button
          label={t("payments.addProof")}
          icon="image-outline"
          size="sm"
          variant="secondary"
          loading={sending}
          onPress={() => void addProof()}
        />
      ) : null}
    </View>
  );
}
