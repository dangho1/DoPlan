import { Sheet } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { useExpenseForm } from "./useExpenseForm";

/**
 * The form for money in a sheet of its own. Give it a new `key` each time it is
 * opened, so that it starts from the beginning.
 */
export function ExpenseSheet({
  visible,
  childId,
  ...form
}: {
  visible: boolean;
  /** Whose it is, or who is chosen from the start. */
  childId?: string;
} & Omit<Parameters<typeof useExpenseForm>[0], "initialChildIds">) {
  const { t } = useLanguage();
  const { body, title, subtitle, footer } = useExpenseForm({
    ...form,
    initialChildIds: childId ? [childId] : [],
  });
  return (
    <Sheet
      visible={visible}
      onClose={form.onClose}
      doneLabel={t("common.done")}
      title={title}
      subtitle={subtitle}
      footer={footer}
    >
      {body}
    </Sheet>
  );
}
