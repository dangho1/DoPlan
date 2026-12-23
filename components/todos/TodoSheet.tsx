import { Sheet } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { useTodoForm } from "./useTodoForm";

type TodoSheetProps = Omit<Parameters<typeof useTodoForm>[0], "onDone"> & {
  visible: boolean;
  onClose: () => void;
};

/** Adds or changes a to-do. Mount with a new key each time it opens. */
export function TodoSheet({ visible, onClose, ...form }: TodoSheetProps) {
  const { t } = useLanguage();
  const { body, footer } = useTodoForm({ ...form, onDone: onClose });
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t(form.todo ? "todo.edit" : "todo.new")}
      subtitle={
        form.todo
          ? form.todo.child_id === null
            ? t("personal.me")
            : form.childOptions.find(({ id }) => id === form.todo?.child_id)?.name
          : undefined
      }
      footer={footer}
    >
      {body}
    </Sheet>
  );
}
