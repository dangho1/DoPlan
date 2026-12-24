import { AppText, Button, Field, Sheet, showToast } from "@/components/ui";
import { useSavePackingLists } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { itemsOnlyOn, PACKING_HOUR, readPackingText } from "@/lib/packing";
import type { Child } from "@/lib/types";
import React, { useState } from "react";
import { View } from "react-native";

/** What the children take along, every time and this time only. Mount it anew for each opening. */
export function PackingSheet({
  going,
  day,
  visible,
  onClose,
  userId,
}: {
  going: Child[];
  /** The day of the handover it was opened from. */
  day: string;
  visible: boolean;
  onClose: () => void;
  userId: string | undefined;
}) {
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const save = useSavePackingLists(userId);
  const always = (child: Child) => (child.packing_list ?? []).join("\n");
  const onlyThen = (child: Child) => itemsOnlyOn(child.packing_once, day).join("\n");
  const [texts, setTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      going.flatMap((child) => [
        [`${child.id}:always`, always(child)],
        [`${child.id}:once`, onlyThen(child)],
      ]),
    ),
  );
  const date = parseLocalDateInput(day)?.toLocaleDateString(getLocale(), {
    day: "numeric",
    month: "long",
  });
  // The columns are not there until packing_list.sql has been run.
  const notReady =
    isNotInstalled(save.error) || going.some((child) => child.packing_once === undefined);

  const changed = going.flatMap((child) => {
    const list = {
      childId: child.id,
      always: readPackingText(texts[`${child.id}:always`]),
      onlyThen: readPackingText(texts[`${child.id}:once`]),
    };
    return list.always.join("\n") === always(child) && list.onlyThen.join("\n") === onlyThen(child)
      ? []
      : [list];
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
              save.mutate({ day, lists: changed }, {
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
          <View key={child.id}>
            <AppText variant="subhead" style={{ marginBottom: spacing.sm }}>
              {child.name.trim()}
            </AppText>
            {(["always", "once"] as const).map((kind) => (
              <Field
                key={kind}
                label={
                  kind === "always" ? t("packing.always") : t("packing.once", { date: date ?? day })
                }
                value={texts[`${child.id}:${kind}`]}
                onChangeText={(text) =>
                  setTexts((current) => ({ ...current, [`${child.id}:${kind}`]: text }))
                }
                placeholder={t(kind === "always" ? "packing.placeholder" : "packing.onceExample")}
                multiline
                editable={!notReady}
                maxLength={2000}
              />
            ))}
          </View>
        ))}
      </View>
    </Sheet>
  );
}
