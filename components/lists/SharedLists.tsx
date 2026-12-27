import { AppText, Button, Card, IconButton } from "@/components/ui";
import { useWhenText } from "@/components/todos/useWhenText";
import { useSharedLists } from "@/hooks/queries/useSharedLists";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { countDone, isListDone, listAsTodo, sortLists, type SharedList } from "@/lib/sharedLists";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { SharedListForm } from "./SharedListForm";
import { SharedListSheet } from "./SharedListSheet";

/** On the to-do page: what is shared with others, with what came from a chat in a card of its own. */
export function SharedLists({ userId }: { userId: string | undefined }) {
  const { data } = useSharedLists(userId);
  const lists = sortLists(data ?? []);
  const fromChats = lists.filter((list) => list.in_chat);
  return (
    <>
      {fromChats.length > 0 ? <ListsCard userId={userId} lists={fromChats} fromChats /> : null}
      <ListsCard userId={userId} lists={lists.filter((list) => !list.in_chat)} />
    </>
  );
}

function ListsCard({
  userId,
  lists,
  fromChats = false,
}: {
  userId: string | undefined;
  lists: SharedList[];
  fromChats?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const whenText = useWhenText();
  const [opened, setOpened] = useState<{ id: string; visible: boolean } | null>(null);
  const [adding, setAdding] = useState({ key: 0, visible: false });
  const openForm = () => setAdding(({ key }) => ({ key: key + 1, visible: true }));
  const shown = lists.find(({ id }) => id === opened?.id);

  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <AppText variant="subhead">{t(fromChats ? "list.fromChats" : "list.title")}</AppText>
        {lists.length > 0 && !fromChats ? (
          <IconButton icon="add" label={t("list.new")} onPress={openForm} />
        ) : null}
      </View>
      {lists.length === 0 ? (
        <>
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
            {t("list.about")}
          </AppText>
          <Button label={t("list.new")} icon="add" size="sm" variant="secondary" onPress={openForm} />
        </>
      ) : (
        lists.map((list) => {
          const others = list.people
            .filter((person) => person.user_id !== userId)
            .map((person) => person.name?.trim())
            .filter(Boolean);
          return (
            <Pressable
              key={list.id}
              accessibilityRole="button"
              onPress={() => setOpened({ id: list.id, visible: true })}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                minHeight: 52,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600" numberOfLines={1}>
                  {list.title}
                </AppText>
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {[
                    isListDone(list) ? t("todo.done") : whenText(listAsTodo(list)),
                    list.items.length > 0
                      ? t("list.count", {
                          done: String(countDone(list.items)),
                          count: String(list.items.length),
                        })
                      : null,
                    others.join(", "),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </AppText>
              </View>
              {fromChats ? (
                <Ionicons name="chatbubble-outline" size={16} color={colors.inkTertiary} />
              ) : null}
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
          );
        })
      )}
      {shown ? (
        <SharedListSheet
          key={shown.id}
          list={shown}
          userId={userId}
          visible={!!opened?.visible}
          onClose={() => setOpened({ id: shown.id, visible: false })}
        />
      ) : null}
      {adding.key > 0 ? (
        <SharedListForm
          key={adding.key}
          visible={adding.visible}
          onClose={() => setAdding(({ key }) => ({ key, visible: false }))}
        />
      ) : null}
    </Card>
  );
}
