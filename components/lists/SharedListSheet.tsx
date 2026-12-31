import { alertFailed } from "@/lib/alertNotSaved";
import { AppText, Button, Field, IconButton, Sheet } from "@/components/ui";
import { useWhenText } from "@/components/todos/useWhenText";
import { useSharedListActions, useSharedListItems } from "@/hooks/queries/useSharedLists";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { isListDone, listAsTodo, MAX_ITEM_LENGTH, type SharedList } from "@/lib/sharedLists";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { ListItems } from "./ListItems";
import { SharedListForm } from "./SharedListForm";

/** A shared list, to tick off and add to. */
export function SharedListSheet({
  list,
  userId,
  visible,
  onClose,
}: {
  list: SharedList;
  userId: string | undefined;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const change = useSharedListItems(list.id, userId);
  const { leave } = useSharedListActions();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState({ key: 0, visible: false });
  const whenText = useWhenText();
  const nameOf = (id: string) =>
    list.people.find((person) => person.user_id === id)?.name?.trim() || t("chat.unknown");
  const others = list.people.filter((person) => person.user_id !== userId);

  const add = () => {
    const title = text.trim();
    if (!title) return;
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
      return;
    }
    setText("");
    change({ kind: "add", title }, () => {
      setText((written) => written || title);
      alertFailed(t("common.error"));
    });
  };

  const askToLeave = () =>
    Alert.alert(t("list.leaveTitle"), t("list.leaveBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("list.leave"),
        style: "destructive",
        onPress: () =>
          leave.mutate(list.id, {
            onSuccess: onClose,
            onError: () => alertFailed(t("common.error")),
          }),
      },
    ]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={list.title}
      subtitle={
        others.length > 0
          ? t("list.seenBy", { names: others.map((person) => nameOf(person.user_id)).join(", ") })
          : t("todo.seenByMe")
      }
      footer={
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Field
            accessibilityLabel={t("list.addItem")}
            value={text}
            onChangeText={setText}
            placeholder={t("list.addItem")}
            autoCapitalize="sentences"
            maxLength={MAX_ITEM_LENGTH}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={add}
            containerStyle={{ flex: 1, marginBottom: 0 }}
          />
          <IconButton icon="add" label={t("common.add")} filled onPress={add} disabled={!text.trim()} />
        </View>
      }
    >
      <AppText variant="footnote" tone="secondary">
        {isListDone(list) ? t("todo.done") : whenText(listAsTodo(list))}
      </AppText>
      {list.notes ? (
        <AppText variant="callout" style={{ marginTop: spacing.xs }}>
          {list.notes}
        </AppText>
      ) : null}
      <ListItems list={list} items={list.items} userId={userId} removable />
      {list.is_owner ? (
        <Button
          label={t("list.edit")}
          size="sm"
          variant="ghost"
          onPress={() => setEditing(({ key }) => ({ key: key + 1, visible: true }))}
          style={{ marginTop: spacing.sm }}
        />
      ) : list.is_member ? (
        <Button
          label={t("list.leave")}
          size="sm"
          variant="ghost"
          disabled={leave.isPending}
          onPress={askToLeave}
          style={{ marginTop: spacing.sm }}
        />
      ) : null}
      {editing.key > 0 ? (
        <SharedListForm
          key={editing.key}
          list={list}
          visible={editing.visible}
          onClose={() => setEditing(({ key }) => ({ key, visible: false }))}
          onRemoved={onClose}
        />
      ) : null}
    </Sheet>
  );
}
