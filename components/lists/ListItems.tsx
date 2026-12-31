import { alertFailed } from "@/lib/alertNotSaved";
import { AppText } from "@/components/ui";
import { FADED } from "@/constants/theme";
import { useSharedListDone, useSharedListItems } from "@/hooks/queries/useSharedLists";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import type { SharedList, SharedListItem } from "@/lib/sharedLists";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Pressable, View } from "react-native";

/** What is on a shared list. The whole row is a tap to tick it off or take that back. */
export function ListItems({
  list,
  items,
  userId,
  removable = false,
  onLongPress,
}: {
  list: SharedList;
  items: readonly SharedListItem[];
  userId: string | undefined;
  /** Shows a cross to take something off the list. */
  removable?: boolean;
  onLongPress?: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const change = useSharedListItems(list.id, userId);
  const setDone = useSharedListDone(userId);
  const nameOf = (id: string) =>
    list.people.find((person) => person.user_id === id)?.name?.trim() || t("chat.unknown");
  const failed = () => alertFailed(t("common.error"));
  const online = () => {
    if (!isOffline()) return true;
    Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
    return false;
  };

  // With nothing on it, the to-do itself is what you tick off.
  const rows = list.items.length > 0 ? items : [{ ...list, title: t("todo.markDone") }];

  return rows.map((item) => (
    <View key={item.id} style={{ flexDirection: "row", alignItems: "center" }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.done }}
        accessibilityLabel={item.title}
        delayLongPress={280}
        onLongPress={onLongPress}
        onPress={() => {
          if (!online()) return;
          if (item.id === list.id) setDone.mutate({ id: list.id, done: !item.done }, { onError: failed });
          else change({ kind: "tick", id: item.id, done: !item.done }, failed);
        }}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 44,
          paddingVertical: 4,
          opacity: pressed ? 0.6 : item.done ? FADED : 1,
        })}
      >
        <Ionicons
          name={item.done ? "checkmark-circle" : "ellipse-outline"}
          size={24}
          color={item.done ? colors.success : colors.inkTertiary}
        />
        <View style={{ flex: 1 }}>
          <AppText
            variant="callout"
            style={item.done ? { textDecorationLine: "line-through" } : undefined}
          >
            {item.title}
          </AppText>
          {item.done && item.done_by ? (
            <AppText variant="caption" tone="secondary">
              {item.done_by === userId ? t("chat.you") : nameOf(item.done_by)}
            </AppText>
          ) : null}
        </View>
      </Pressable>
      {removable && item.id !== list.id ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("common.delete")}: ${item.title}`}
          hitSlop={4}
          onPress={() =>
            Alert.alert(t("list.removeItem", { title: item.title }), undefined, [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("common.delete"),
                style: "destructive",
                onPress: () => {
                  if (online()) change({ kind: "remove", id: item.id }, failed);
                },
              },
            ])
          }
          style={{ padding: spacing.sm }}
        >
          <Ionicons name="close" size={18} color={colors.inkTertiary} />
        </Pressable>
      ) : null}
    </View>
  ));
}
