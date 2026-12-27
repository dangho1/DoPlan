import { useDeleteChild } from "@/hooks/queries/useChildren";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { sameName } from "@/lib/names";
import { useIsOffline } from "@/lib/network";
import React, { useState } from "react";
import { AppText, Button, Field, HoldButton, Sheet } from "./ui";

/**
 * Leaving a child, or deleting it when nobody else has it. Neither happens by
 * mistake: the button is held, and to delete, the name is written first.
 */
export function LeaveChildSheet({
  userId,
  child,
  others,
  visible,
  onClose,
  onDone,
}: {
  userId: string | undefined;
  child: { id: string; name: string };
  /** The other guardians, as they are shown. Empty when there is only me. */
  others: string;
  visible: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const leave = useDeleteChild(userId);
  const [typed, setTyped] = useState("");
  const isShared = others !== "";
  const isReady = !offline && (isShared || sameName(typed, child.name));
  const label = t(isShared ? "childSettings.leaveChild" : "childSettings.deleteForever", {
    name: child.name,
  });

  const close = () => {
    if (leave.isPending) return;
    setTyped("");
    leave.reset();
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t(isShared ? "childSettings.leaveTitle" : "childSettings.deleteTitle", {
        name: child.name,
      })}
      footer={
        isReady && !leave.isPending ? (
          <HoldButton
            label={label}
            icon={isShared ? "exit-outline" : "trash-outline"}
            tone="danger"
            onHeld={() => leave.mutate({ childId: child.id, isShared }, { onSuccess: onDone })}
          />
        ) : (
          <Button label={label} variant="danger" disabled loading={leave.isPending} onPress={close} />
        )
      }
    >
      <AppText variant="callout" style={{ marginBottom: spacing.lg }}>
        {isShared
          ? t("childSettings.leaveBody", { child: child.name, name: others })
          : t("childSettings.deleteBody")}
      </AppText>
      {isShared ? null : (
        <Field
          label={t("childSettings.typeName", { name: child.name })}
          value={typed}
          onChangeText={setTyped}
          autoCorrect={false}
        />
      )}
      {leave.isError ? (
        <AppText variant="footnote" tone="danger" style={{ marginBottom: spacing.md }}>
          {t("childSettings.leaveFailed")}
        </AppText>
      ) : null}
    </Sheet>
  );
}
