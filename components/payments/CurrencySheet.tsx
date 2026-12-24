import { AppText, Chip, Sheet } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { View } from "react-native";

export function CurrencySheet({
  visible,
  onClose,
  hint,
  value,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  hint?: string;
  /** Null when the children have different ones. */
  value: CurrencyCode | null;
  onChange: (code: CurrencyCode) => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("expenses.changeCurrency")}
      subtitle={t("expenses.currencyHint")}
    >
      {hint ? (
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
          {hint}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {CURRENCY_CODES.map((code) => (
          <Chip
            key={code}
            label={`${code} · ${CURRENCIES[code].symbol}`}
            selected={code === value}
            onPress={() => onChange(code)}
          />
        ))}
      </View>
    </Sheet>
  );
}
