import { itemText } from "@/components/handover/HandoverItems";
import { AppText, Button, Chip, Field, Sheet, showToast } from "@/components/ui";
import { useSendHandover } from "@/hooks/queries/useHandoverNotes";
import { useTheme } from "@/hooks/useTheme";
import {
  HANDOVER_CHOICES,
  MAX_ITEM,
  MAX_NOTE,
  ownItemsBefore,
  readOwnItem,
  toItem,
  type HandoverNote,
} from "@/lib/handoverNotes";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import type { Child } from "@/lib/types";
import React, { useState } from "react";
import { View } from "react-native";

type Draft = { items: string[]; note: string; own: string[] };

/** What the next parent needs to know, ticked. Mount it anew for each opening. */
export function HandoverSheet({
  going,
  day,
  to,
  who,
  notes,
  userId,
  visible,
  onClose,
}: {
  going: Child[];
  day: string;
  to: string[];
  /** The names of whoever takes over. */
  who: string;
  notes: HandoverNote[];
  userId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const send = useSendHandover();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      going.map((child) => {
        const sent = notes.find(
          (note) => note.child_id === child.id && note.day === day && note.from_user === userId,
        );
        return [
          child.id,
          {
            items: sent?.items ?? [],
            note: sent?.note ?? "",
            own: ownItemsBefore(notes, child.id, userId),
          },
        ];
      }),
    ),
  );
  /** For which child own words are being written. */
  const [adding, setAdding] = useState<{ childId: string; text: string } | null>(null);

  const change = (childId: string, next: (draft: Draft) => Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [childId]: { ...all[childId], ...next(all[childId]) } }));

  const withOwn = (draft: Draft, text: string): Draft => {
    const item = readOwnItem(text);
    if (!item) return draft;
    const same = (other: string) => other.toLowerCase() === item.toLowerCase();
    const known = draft.own.find(same) ?? item;
    return {
      ...draft,
      own: draft.own.some(same) ? draft.own : [...draft.own, item],
      items: draft.items.includes(known) ? draft.items : [...draft.items, known],
    };
  };
  const add = () => {
    if (adding) change(adding.childId, (draft) => withOwn(draft, adding.text));
    setAdding(null);
  };

  const submit = () =>
    send.mutate(
      {
        day,
        to,
        notes: going.map(({ id }) => {
          // Something written but not added yet is meant to go along.
          const draft = adding?.childId === id ? withOwn(drafts[id], adding.text) : drafts[id];
          return { child: id, items: draft.items, note: draft.note.trim() };
        }),
      },
      {
        onSuccess: () => {
          onClose();
          showToast(t("handover.sentTo", { who }));
        },
      },
    );

  const message = send.isError ? t("handover.failed") : offline ? t("handover.offline") : null;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("handover.title")}
      subtitle={t("handover.hint", { who })}
      footer={
        <>
          {message ? (
            <AppText
              variant="footnote"
              tone={send.isError ? "danger" : "secondary"}
              style={{ marginBottom: spacing.sm }}
            >
              {message}
            </AppText>
          ) : null}
          <Button
            label={t("handover.send")}
            size="lg"
            loading={send.isPending}
            disabled={offline}
            onPress={submit}
          />
        </>
      }
    >
      <View style={{ gap: spacing.lg }}>
        {going.map((child) => {
          const draft = drafts[child.id];
          return (
            <View key={child.id} style={{ gap: spacing.md }}>
              {going.length > 1 ? <AppText variant="subhead">{child.name.trim()}</AppText> : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                {[...HANDOVER_CHOICES.map(toItem), ...draft.own].map((item) => (
                  <Chip
                    key={item}
                    label={itemText(item)}
                    selected={draft.items.includes(item)}
                    onPress={() =>
                      change(child.id, ({ items }) => ({
                        items: items.includes(item)
                          ? items.filter((other) => other !== item)
                          : [...items, item],
                      }))
                    }
                  />
                ))}
                <Chip
                  label={t("handover.own")}
                  onPress={() => {
                    add();
                    setAdding({ childId: child.id, text: "" });
                  }}
                />
              </View>
              {adding?.childId === child.id ? (
                <Field
                  label={t("handover.ownLabel")}
                  value={adding.text}
                  onChangeText={(text) => setAdding({ childId: child.id, text })}
                  placeholder={t("handover.ownExample")}
                  maxLength={MAX_ITEM}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={add}
                  onBlur={add}
                  containerStyle={{ marginBottom: 0 }}
                />
              ) : null}
              <Field
                label={t("handover.note")}
                value={draft.note}
                onChangeText={(note) => change(child.id, () => ({ note }))}
                placeholder={t("handover.noteExample")}
                maxLength={MAX_NOTE}
                containerStyle={{ marginBottom: 0 }}
              />
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

