import { Button, Field, Sheet } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import { swishNumber } from "@/lib/swish";
import React, { useState } from "react";

/** For paying someone who has not added a phone number. Nothing is saved. */
export function SwishNumberSheet({
  visible,
  onClose,
  name,
  sum,
  onPay,
}: {
  visible: boolean;
  onClose: () => void;
  name: string;
  sum: string;
  onPay: (number: string) => void;
}) {
  const { t } = useLanguage();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("expenses.swish")}
      subtitle={`${sum} · ${name}`}
      footer={
        <Button
          label={t("payments.openSwish")}
          onPress={() => {
            const number = swishNumber(phone, true);
            if (!number) return setError(t("payments.badNumber"));
            onClose();
            onPay(number);
          }}
        />
      }
    >
      <Field
        label={t("payments.theirNumber", { name })}
        hint={t("payments.theirNumberHint", { name })}
        error={error}
        value={phone}
        onChangeText={(value) => {
          setPhone(value);
          setError(null);
        }}
        placeholder="070 123 45 67"
        keyboardType="phone-pad"
        autoFocus
      />
    </Sheet>
  );
}
