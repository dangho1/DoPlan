import { FADED } from "@/constants/theme";
import { AttachmentMessage } from "@/components/chat/AttachmentMessage";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { paymentStatusLook } from "@/components/payments/PaymentCard";
import { AppText, Sheet } from "@/components/ui";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { splitByPaid } from "@/lib/paymentProof";
import { getPaymentStatus, isLapsedPayment } from "@/lib/settleUp";
import type { Message } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

/** Who has paid a request and who has not, for whoever sent it. */
export function PaymentStatusSheet({
  visible,
  onClose,
  payments,
  userId,
  currency,
  about,
  nameOf,
  proofOf,
}: {
  visible: boolean;
  onClose: () => void;
  payments: ExpenseSettlement[];
  userId: string | undefined;
  currency: string;
  /** What the money is for. */
  about: string;
  nameOf: (userId: string) => string;
  /** The picture they answered with, if any. */
  proofOf: (userId: string) => Message | null;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { paid, unpaid } = splitByPaid(payments);
  const waiting = payments.find((payment) => getPaymentStatus(payment) === "requested");

  const renderGroup = (title: string, group: ExpenseSettlement[]) =>
    group.length === 0 ? null : (
      <View style={{ marginBottom: spacing.md }}>
        <AppText variant="label" tone="secondary" accessibilityRole="header">
          {`${title} (${group.length})`}
        </AppText>
        {group.map((payment) => {
          const status = getPaymentStatus(payment);
          const { icon, color } = paymentStatusLook(status, colors);
          const name = nameOf(payment.from_user_id);
          const proof = proofOf(payment.from_user_id);
          return (
            <View
              key={payment.id}
              style={{
                gap: spacing.sm,
                opacity: isLapsedPayment(payment) ? FADED : 1,
                paddingVertical: spacing.sm,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                <Ionicons name={icon} size={20} color={color} />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" weight="600" numberOfLines={1}>
                    {name}
                  </AppText>
                  <AppText variant="caption" style={{ color }}>
                    {t(isLapsedPayment(payment) ? "inbox.lapsed" : `payments.${status}`)}
                  </AppText>
                </View>
                <AppText variant="callout" weight="600">
                  {formatMoney(payment.amount, currency, getLocale())}
                </AppText>
              </View>
              {proof ? <AttachmentMessage message={proof} mine={false} /> : null}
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

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("payments.statusTitle")}
      subtitle={about || undefined}
      footer={
        waiting ? (
          <PaymentActions
            payment={waiting}
            userId={userId}
            currency={currency}
            otherName={nameOf(waiting.from_user_id)}
            show="cancel"
          />
        ) : undefined
      }
    >
      {renderGroup(t("payments.paidGroup"), paid)}
      {renderGroup(t("payments.unpaidGroup"), unpaid)}
    </Sheet>
  );
}
