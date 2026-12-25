import { AppText, Card } from "@/components/ui";
import { useDeleteSettlement, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { getParentName, type Parent } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getPaymentChildren, getPaymentStatus } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";

const SHOWN = 5;

/** What has been paid between them, and whether it has been confirmed. */
export const isInHistory = (payment: ExpenseSettlement) =>
  ["pending", "confirmed", "declined"].includes(getPaymentStatus(payment));

export function PaymentHistory({
  payments,
  parents,
  childList,
  userId,
  alwaysNameChild = false,
}: {
  payments: readonly ExpenseSettlement[];
  parents: readonly Parent[];
  childList: readonly { id: string; name: string; currency?: string | null }[];
  userId: string | undefined;
  /** When the page is about more than one child. */
  alwaysNameChild?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const deleteSettlement = useDeleteSettlement();
  const [showAll, setShowAll] = useState(false);
  if (payments.length === 0) return null;

  const nameOf = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : t("child.guardian");
  };

  const confirmDelete = (id: string) =>
    Alert.alert(t("expenses.undoPaymentTitle"), t("expenses.undoPaymentBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          deleteSettlement.mutate(id, {
            onError: () => Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
          }),
      },
    ]);

  return (
    <Card style={{ marginBottom: spacing.lg }}>
      <AppText variant="subhead">{t("expenses.settledUp")}</AppText>
      {payments.slice(0, showAll ? undefined : SHOWN).map((payment) => {
        const status = getPaymentStatus(payment);
        // Once confirmed, only who paid can take it back.
        const remover = status === "confirmed" ? payment.from_user_id : payment.created_by;
        const ids = getPaymentChildren(payment);
        const about = childList.filter(({ id }) => ids.includes(id));
        return (
          <View
            key={payment.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: spacing.sm,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="callout">
                {t("expenses.paidTo", {
                  from: nameOf(payment.from_user_id),
                  to: nameOf(payment.to_user_id),
                })}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {[
                  new Date(`${payment.date}T00:00:00`).toLocaleDateString(getLocale(), {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  }),
                  status === "confirmed" ? null : t(`payments.${status}`),
                  alwaysNameChild || ids.length > 1
                    ? about.map(({ name }) => name.trim()).join(", ")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>
            <AppText variant="callout" weight="600">
              {formatMoney(payment.amount, payment.currency ?? about[0]?.currency, getLocale())}
            </AppText>
            {remover === userId ? (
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
