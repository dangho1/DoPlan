import { AppText, Chip, Field } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getSplit, type SplitChoice } from "@/lib/settleUp";
import React from "react";
import { View } from "react-native";

type Props = {
  people: readonly { id: string; name: string }[];
  userId: string | undefined;
  /** The child, when they can have paid without having an account. */
  childPayer?: { id: string; name: string } | null;
  payerLabel: string;
  payerId: string | null;
  onPayer: (id: string) => void;
  value: SplitChoice;
  onChange: (value: SplitChoice) => void;
  /** Null while there is none to split. */
  amount: number | null;
  currency: string;
};

/** Who pays a cost, who shares it and how much each of them stands for. */
export function CostSplit({
  people,
  userId,
  childPayer,
  payerLabel,
  payerId,
  onPayer,
  value,
  onChange,
  amount,
  currency,
}: Props) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { sharers, parts } = value;
  const { uneven, lastSharer, remainder } = getSplit(value, amount, userId);
  const nameOf = (id: string) =>
    people.find((person) => person.id === id)?.name ?? t("child.guardian");
  const money = (sum: number) => formatMoney(sum, currency, getLocale());

  const label = (text: string) => (
    <AppText
      variant="label"
      tone="secondary"
      style={{ marginTop: spacing.md, marginBottom: 4 }}
    >
      {text}
    </AppText>
  );

  return (
    <>
      {label(payerLabel)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {[...people, ...(childPayer ? [childPayer] : [])].map(({ id, name }) => (
          <Chip key={id} label={name} selected={id === payerId} onPress={() => onPayer(id)} />
        ))}
      </View>
      {childPayer && childPayer.id === payerId ? (
        <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
          {t("expenses.childPaid", { name: childPayer.name })}
        </AppText>
      ) : null}
      {people.length > 1 ? (
        <>
          {label(t("expenses.whoShares"))}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {people.map(({ id, name }) => {
              const selected = sharers.includes(id);
              return (
                <Chip
                  key={id}
                  label={name}
                  selected={selected}
                  onPress={() => {
                    // Someone always has to stand for it.
                    if (selected && sharers.length === 1) return;
                    onChange({
                      parts,
                      sharers: selected
                        ? sharers.filter((other) => other !== id)
                        : [...sharers, id],
                    });
                  }}
                />
              );
            })}
          </View>
          <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.sm }}>
            <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {sharers.length === 1
                ? t("expenses.shareWhole", { name: nameOf(sharers[0]) })
                : uneven || !amount
                  ? t(uneven ? "expenses.shareUneven" : "expenses.shareEqual")
                  : t("expenses.shareEach", { amount: money(amount / sharers.length) })}
            </AppText>
            {sharers.length > 1 ? (
              <AppText
                variant="footnote"
                weight="600"
                tone="primary"
                accessibilityRole="button"
                onPress={() => onChange({ sharers, parts: parts ? null : {} })}
              >
                {t(uneven ? "expenses.splitEqually" : "expenses.splitUnevenly")}
              </AppText>
            ) : null}
          </View>
          {uneven ? (
            <View style={{ marginTop: spacing.md }}>
              {sharers
                .filter((id) => id !== lastSharer)
                .map((id) => (
                  <Field
                    key={id}
                    label={`${t("payments.pays", { name: nameOf(id) })} (${currency})`}
                    value={parts?.[id] ?? ""}
                    onChangeText={(text) => onChange({ sharers, parts: { ...parts, [id]: text } })}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    containerStyle={{ marginBottom: spacing.sm }}
                  />
                ))}
              {remainder !== null && lastSharer ? (
                <AppText variant="footnote" tone="secondary">
                  {t("expenses.paysRest", { name: nameOf(lastSharer), amount: money(remainder) })}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}
