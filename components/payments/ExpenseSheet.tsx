import { Sheet } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import type { Expense } from "@/lib/types";
import React from "react";
import { useExpenseForm } from "./useExpenseForm";

/**
 * The cost form in a sheet of its own. Give it a new `key` each time it is
 * opened, so that it starts from the beginning.
 */
export function ExpenseSheet({
  visible,
  onClose,
  userId,
  childId,
  editing,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  /** Whose it is, or who is chosen from the start. */
  childId?: string;
  editing?: Expense | null;
}) {
  const { t } = useLanguage();
  const { body, title, subtitle, footer } = useExpenseForm({
    onClose,
    userId,
    initialChildIds: childId ? [childId] : [],
    editing,
    autoFocus: true,
  });
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      doneLabel={t("common.done")}
      title={title}
      subtitle={subtitle}
      footer={footer}
    >
      {body}
    </Sheet>
  );
}
