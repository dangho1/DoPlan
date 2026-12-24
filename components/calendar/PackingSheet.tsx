import { AppText, Button, Field, Sheet, showToast } from "@/components/ui";
import { useSavePackingLists } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { PACKING_HOUR, readPackingText } from "@/lib/packing";
import type { Child } from "@/lib/types";
import React, { useState } from "react";
import { View } from "react-native";

/** What the children take along on every handover. Mount it anew for each opening. */
export function PackingSheet({
  going,
  visible,
  onClose,
  userId,
}: {
  going: Child[];
  visible: boolean;
  onClose: () => void;
  userId: string | undefined;
}) {
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const save = useSavePackingLists(userId);
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(going.map((child) => [child.id, (child.packing_list ?? []).join("\n")])),
  );
  // The column is not there until packing_list.sql has been run.
  const notReady =
    isNotInstalled(save.error) || going.some((child) => child.packing_list === undefined);

  const changed = going.flatMap((child) => {
    const items = readPackingText(texts[child.id] ?? "");
    return items.join("\n") === (child.packing_list ?? []).join("\n")
      ? []
      : [{ childId: child.id, items }];
  });

  const message = notReady
    ? t("changes.notReady")
    : save.isError
      ? t("packing.failed")
      : offline
        ? t("packing.offline")
        : null;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("packing.title")}
      subtitle={t("packing.hint", { hour: String(PACKING_HOUR) })}
      footer={
        <>
          {message ? (
            <AppText
              variant="footnote"
              tone={save.isError && !notReady ? "danger" : "secondary"}
              style={{ marginBottom: spacing.sm }}
            >
              {message}
            </AppText>
          ) : null}
          <Button
            label={t("common.save")}
            size="lg"
            loading={save.isPending}
            disabled={notReady || offline || changed.length === 0}
            onPress={() =>
              save.mutate(changed, {
                onSuccess: () => {
                  onClose();
                  showToast(t("packing.saved"));
                },
              })
            }
          />
        </>
      }
    >
      <View>
        {going.map((child) => (
          <Field
            key={child.id}
            label={child.name.trim()}
            value={texts[child.id]}
            onChangeText={(text) => setTexts((current) => ({ ...current, [child.id]: text }))}
            placeholder={t("packing.placeholder")}
            multiline
            editable={!notReady}
            autoFocus={going.length === 1 && !notReady}
            maxLength={2000}
          />
        ))}
      </View>
    </Sheet>
  );
}
