import { AppText } from "@/components/ui";
import { usePaymentReceipt, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { openReceipt } from "@/lib/receipts";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable } from "react-native";

/** Opens the receipt of what a payment is for, when there is one. */
export function PaymentReceipt({ payment }: { payment: ExpenseSettlement }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const { data: path } = usePaymentReceipt(payment);
  if (!path) return null;

  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => void openReceipt(path)}
      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
    >
      <Ionicons name="document-attach-outline" size={15} color={colors.primary} />
      <AppText variant="footnote" weight="600" tone="primary">
        {t("expenses.viewReceipt")}
      </AppText>
    </Pressable>
  );
}
