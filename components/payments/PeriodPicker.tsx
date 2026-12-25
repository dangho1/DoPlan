import { Segmented } from "@/components/ui";
import type { Period } from "@/lib/familyExpenses";
import { useLanguage } from "@/lib/i18n";
import React from "react";

export const SPENT_KEYS = {
  week: "expenses.spentWeek",
  month: "expenses.spentMonth",
  year: "expenses.spentYear",
  total: "expenses.spentTotal",
} as const;

export function PeriodPicker({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) {
  const { t } = useLanguage();
  return (
    <Segmented
      options={[
        { value: "week", label: t("expenses.week") },
        { value: "month", label: t("expenses.month") },
        { value: "year", label: t("expenses.year") },
        { value: "total", label: t("expenses.allTime") },
      ]}
      value={value}
      onChange={onChange}
      compact
    />
  );
}
