import type { AddFormKind } from "@/components/calendar/ChildCalendarSheets";
import { ExpenseSheet } from "@/components/payments/ExpenseSheet";
import { useChildren } from "@/hooks/queries/useChildren";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useSubscription } from "@/lib/subscription";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";
import { ChoiceRow } from "./ui";

/** What people come for most often, so that nobody has to know where it is. */
export function QuickActions({
  userId,
  onAdd,
}: {
  userId: string | undefined;
  onAdd: (form: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const router = useRouter();
  const { isPro, isLoading: checkingPro } = useSubscription();
  const { data: children = [] } = useChildren(userId);
  const kidOf = useKidChildIds();
  const [expense, setExpense] = useState({ key: 0, open: false });
  // A child's own account neither changes the schedule nor adds costs.
  const isGuardian = children.some((child) => !kidOf.includes(child.id));

  const addExpense = () => {
    if (isPro) setExpense(({ key }) => ({ key: key + 1, open: true }));
    else if (!checkingPro) router.push("/paywall");
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      <ChoiceRow
        choices={[
          ...(isGuardian
            ? [
                {
                  key: "swap",
                  icon: "swap-horizontal" as const,
                  label: t("home.swapDay"),
                  onPress: () => onAdd("responsibility"),
                },
              ]
            : []),
          {
            key: "event",
            icon: "calendar-outline",
            label: t("home.newEvent"),
            onPress: () => onAdd("event"),
          },
          ...(isGuardian
            ? [
                {
                  key: "expense",
                  icon: "wallet-outline" as const,
                  label: t("home.shareCost"),
                  onPress: addExpense,
                },
              ]
            : []),
        ]}
      />
      {userId && expense.key > 0 ? (
        <ExpenseSheet
          key={expense.key}
          visible={expense.open}
          onClose={() => setExpense(({ key }) => ({ key, open: false }))}
          userId={userId}
        />
      ) : null}
    </View>
  );
}
