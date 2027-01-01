import { alertFailed } from "@/lib/alertNotSaved";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { paymentStatusLook } from "@/components/payments/PaymentCard";
import { AppText, Card } from "@/components/ui";
import { useDeleteSettlement, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { getParentName, type Parent } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/currency";
import { describeReasons } from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getPaymentChildren, getPaymentStatus, isPaid } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";

const SHOWN = 5;

/** What has been paid between them, or was said to be. */
export const isInHistory = (payment: ExpenseSettlement) =>
  ["pending", "confirmed", "declined", "unconfirmed"].includes(getPaymentStatus(payment));

export function PaymentHistory({
  payments,
  parents,
  childList,
  userId,
  alwaysNameChild = false,
  names,
  costNames,
}: {
  payments: readonly ExpenseSettlement[];
  parents: readonly Parent[];
  childList: readonly { id: string; name: string; currency?: string | null }[];
  userId: string | undefined;
  /** When the page is about more than one child. */
  alwaysNameChild?: boolean;
  /** For those who share no child. */
  names?: Record<string, string>;
  /** What the expenses are called, for payments that do not say what they are for. */
  costNames?: Record<string, string>;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const deleteSettlement = useDeleteSettlement();
  const [showAll, setShowAll] = useState(false);
  if (payments.length === 0) return null;

  const nameOf = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : (names?.[id] ?? t("child.guardian"));
  };

  const confirmDelete = (id: string) =>
    Alert.alert(t("expenses.undoPaymentTitle"), t("expenses.undoPaymentBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          deleteSettlement.mutate(id, {
            onError: () => alertFailed(t("common.deleteFailed")),
          }),
      },
    ]);

  return (
    <Card style={{ marginBottom: spacing.lg }}>
      <AppText variant="subhead">{t("expenses.settledUp")}</AppText>
      {payments.slice(0, showAll ? undefined : SHOWN).map((payment) => {
        const status = getPaymentStatus(payment);
        const paid = isPaid(payment);
        // Only who paid can take it back, and what they were asked for once it is confirmed.
        const removable =
          payment.from_user_id === userId &&
          (status === "confirmed" ||
            status === "unconfirmed" ||
            (isInHistory(payment) && payment.created_by === userId));
        const asked = payment.to_user_id === userId;
        const ids = getPaymentChildren(payment);
        const about = childList.filter(({ id }) => ids.includes(id));
        const currency = payment.currency ?? about[0]?.currency ?? DEFAULT_CURRENCY;
        return (
          <View
            key={payment.id}
            style={{
              gap: spacing.sm,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <AppText variant="callout">
                  {t(paid ? "expenses.paidTo" : "expenses.toPayTo", {
                    from: nameOf(payment.from_user_id),
                    to: nameOf(payment.to_user_id),
                  })}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  <AppText variant="caption" style={{ color: paymentStatusLook(status, colors).color }}>
                    {t(`payments.${status}`)}
                  </AppText>
                  {[
                    "",
                    payment.note ||
                      describeReasons(
                        (payment.expense_ids ?? []).map((id) => ({
                          description: costNames?.[id] ?? "",
                        })),
                      ),
                    new Date(`${payment.date}T00:00:00`).toLocaleDateString(getLocale(), {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    }),
                    alwaysNameChild || ids.length > 1
                      ? about.map(({ name }) => name.trim()).join(", ")
                      : null,
                  ]
                    .filter((part, index) => index === 0 || !!part)
                    .join(" · ")}
                </AppText>
              </View>
              <AppText variant="callout" weight="600">
                {formatMoney(payment.amount, currency, getLocale())}
              </AppText>
              {removable ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("expenses.undoPaymentTitle")}
                  hitSlop={12}
                  onPress={() => confirmDelete(payment.id)}
                >
                  <Ionicons name="trash-outline" size={17} color={colors.inkTertiary} />
                </Pressable>
              ) : null}
            </View>
            {asked && status === "pending" ? (
              <PaymentActions
                payment={payment}
                userId={userId}
                currency={currency}
                otherName={nameOf(payment.from_user_id)}
              />
            ) : null}
          </View>
        );
      })}
      {payments.length > SHOWN && !showAll ? (
        <AppText
          variant="footnote"
          weight="600"
          tone="primary"
          accessibilityRole="button"
          onPress={() => setShowAll(true)}
          style={{ marginTop: spacing.md }}
        >
          {t("expenses.showAll", { count: String(payments.length) })}
        </AppText>
      ) : null}
    </Card>
  );
}
