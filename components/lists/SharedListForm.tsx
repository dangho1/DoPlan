import { alertFailed } from "@/lib/alertNotSaved";
import { AppText, Button, Chip, Field, Sheet, showToast } from "@/components/ui";
import { useTodoFields } from "@/components/todos/useTodoFields";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useFriends } from "@/hooks/queries/useFriendships";
import { useSharedListActions, useSharedLists } from "@/hooks/queries/useSharedLists";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { newId } from "@/lib/outbox";
import { itemsFromText, sortLists, type SharedList } from "@/lib/sharedLists";
import React, { useRef, useState } from "react";
import { Alert, View } from "react-native";

/**
 * Makes a shared list, or changes who has it. From a chat everyone there gets
 * it, so nobody is picked, and one that already exists can be sent instead.
 */
export function SharedListForm({
  visible,
  onClose,
  list,
  conversationId,
  onRemoved,
}: {
  visible: boolean;
  onClose: () => void;
  /** The one to change; leave out to make a new one. */
  list?: SharedList;
  /** The chat to send it in. */
  conversationId?: string;
  onRemoved?: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const { data: friends = [] } = useFriends(user?.id);
  const { data: lists } = useSharedLists(user?.id);
  const { create, send, change, remove } = useSharedListActions();
  // The same questions as for any other to-do.
  const { values, renderFields } = useTodoFields({ initial: list });
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>(
    list?.member_ids.filter((id) => id !== user?.id) ?? [],
  );
  /** One to send as it is; null for a new one. */
  const [existingId, setExistingId] = useState<string | null>(null);
  // Trying again must not make another one.
  const id = useRef(newId());
  const made = useRef(false);

  const people = [
    ...new Map(
      [
        ...friends.map((friend) => ({ id: friend.user_id, name: friend.display_name })),
        ...Object.values(guardians)
          .flat()
          .map(({ userId, name }) => ({ id: userId, name })),
        ...(list?.people ?? [])
          .filter((person) => list?.member_ids.includes(person.user_id))
          .map((person) => ({ id: person.user_id, name: person.name ?? "" })),
      ]
        .filter((person) => person.id !== user?.id)
        .map((person) => [person.id, { ...person, name: person.name.trim() || t("chat.unknown") }]),
    ).values(),
  ];
  const all = people.length > 0 && people.every((person) => picked.includes(person.id));
  const others = conversationId ? sortLists(lists ?? []) : [];
  const existing = others.find((other) => other.id === existingId);
  const busy = create.isPending || send.isPending || change.isPending || remove.isPending;

  const failed = (cause: unknown) =>
    isNotInstalled(cause)
      ? Alert.alert(t("list.notReady"), t("inbox.reminderUnavailableBody"))
      : alertFailed(t("list.notSaved"));

  const save = async () => {
    const name = existing?.title ?? values.title;
    if (!name) return Alert.alert(t("todo.titleMissing"));
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
      return;
    }
    try {
      if (list) {
        await change.mutateAsync({ id: list.id, ...values, people: picked });
      } else {
        if (!existing && !made.current) {
          await create.mutateAsync({
            id: id.current,
            ...values,
            items: itemsFromText(text).slice(0, 100),
            people: conversationId ? [] : picked,
          });
          made.current = true;
        }
        if (conversationId) {
          await send.mutateAsync({
            id: existing?.id ?? id.current,
            conversationId,
            message: `${t("list.shared")}: ${name}`,
          });
        }
      }
      onClose();
      showToast(t(conversationId ? "list.sent" : "list.saved"));
    } catch (cause) {
      failed(cause);
    }
  };

  const askToRemove = () =>
    Alert.alert(t("list.deleteTitle"), t("list.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => list && remove.mutate(list.id, { onSuccess: onRemoved, onError: failed }),
      },
    ]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t(list ? "list.edit" : conversationId ? "list.shared" : "list.new")}
      footer={
        <Button
          label={t(list ? "common.save" : conversationId ? "list.send" : "todo.add")}
          loading={busy}
          onPress={() => void save()}
        />
      }
    >
      {others.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm }}>
          <Chip label={t("list.new")} selected={!existing} onPress={() => setExistingId(null)} />
          {others.map((other) => (
            <Chip
              key={other.id}
              label={other.title}
              selected={other.id === existingId}
              onPress={() => {
                setExistingId(other.id);
              }}
            />
          ))}
        </View>
      ) : null}

      {conversationId ? (
        <AppText variant="caption" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {t("list.chatHint")}
        </AppText>
      ) : (
        <View style={{ marginBottom: spacing.sm }}>
          <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
            {t("list.people")}
          </AppText>
          {people.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {people.length > 1 ? (
                <Chip
                  label={t("calendar.allChildren")}
                  selected={all}
                  onPress={() => {
                    setPicked(all ? [] : people.map((person) => person.id));
                  }}
                />
              ) : null}
              {people.map((person) => (
                <Chip
                  key={person.id}
                  label={person.name}
                  selected={picked.includes(person.id)}
                  onPress={() => {
                    setPicked((ids) =>
                      ids.includes(person.id)
                        ? ids.filter((other) => other !== person.id)
                        : [...ids, person.id],
                    );
                  }}
                />
              ))}
            </View>
          ) : null}
          {picked.length === 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ marginTop: people.length > 0 ? spacing.sm : 0 }}>
              {t(people.length > 0 ? "list.onlyYou" : "list.nobody")}
            </AppText>
          ) : null}
        </View>
      )}
      {existing ? (
        <AppText variant="callout" tone="secondary" numberOfLines={6}>
          {[existing.title, ...existing.items.map((item) => item.title)].join(", ")}
        </AppText>
      ) : (
        renderFields({
          isList: true,
          afterTitle: list ? null : (
            <Field
              label={t("list.items")}
              value={text}
              onChangeText={setText}
              placeholder={t("list.itemsPlaceholder")}
              autoCapitalize="sentences"
              multiline
              maxLength={4000}
            />
          ),
        })
      )}
      {list ? (
        <Button
          label={t("list.delete")}
          icon="trash-outline"
          variant="ghost"
          disabled={busy}
          onPress={askToRemove}
          style={{ marginTop: spacing.md }}
        />
      ) : null}
    </Sheet>
  );
}
