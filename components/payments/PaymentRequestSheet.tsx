import { AppText, Button, Field, Sheet } from "@/components/ui";
import { useSendRequest } from "@/hooks/useSendRequest";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { parseAmount, scaleParts, type ChildPart } from "@/lib/settleUp";
import React, { useState } from "react";

/** Asks someone for what they owe. Something new is asked for with the cost form. */
export function PaymentRequestSheet({
  visible,
  onClose,
  userId,
  person,
  parts,
  currency,
  childNames,
  note,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  person: { userId: string; name: string };
  /** What they owe for each child. */
  parts: ChildPart[];
  currency: string;
  childNames: string;
  /** What the debt is for. */
  note: string;
}) {
  const { t } = useLanguage();
  const owed = Math.round(parts.reduce((sum, part) => sum + part.amount, 0) * 100) / 100;
  const [amount, setAmount] = useState(String(owed));
  const [error, setError] = useState<string | null>(null);
  const { send, sending } = useSendRequest(userId);
  const total = parseAmount(amount);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("payments.request")}
      subtitle={[note, childNames].filter(Boolean).join(" · ")}
      footer={
        <Button
          label={
            total
              ? t("payments.askFor", {
                  name: person.name,
                  amount: formatMoney(total, currency, getLocale()),
                })
              : t("payments.send")
          }
          loading={sending}
          onPress={() => {
            if (!total) return setError(t("expenses.needAmount"));
            send(
              {
                people: [person],
                amounts: { [person.userId]: total },
                currency,
                note,
                childIds: parts.map(({ childId }) => childId),
                childNames,
                parts: scaleParts(parts, total),
              },
              onClose,
            );
          }}
        />
      }
    >
      <Field
        label={t("expenses.amountIn", { currency })}
        value={amount}
        onChangeText={(value) => {
          setAmount(value);
          setError(null);
        }}
        placeholder="0"
        keyboardType="decimal-pad"
      />
      {error ? (
        <AppText variant="footnote" tone="danger">
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
