import { AppText } from "@/components/ui";
import { useWhenText } from "@/components/todos/useWhenText";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { countDone, isListDone, itemsForCard, listAsTodo, type SharedList } from "@/lib/sharedLists";
import React from "react";
import { Pressable, View } from "react-native";
import { ListItems } from "./ListItems";

/** How many a message shows; the rest are in the list itself. */
const ROOM = 5;

/** A shared list inside a chat, to tick off right there. */
export function SharedListCard({
  list,
  userId,
  onOpen,
  onLongPress,
}: {
  list: SharedList;
  userId: string | undefined;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const whenText = useWhenText();
  const shown = itemsForCard(list.items, ROOM);
  const hidden = list.items.length - shown.length;

  return (
    <View style={{ width: 250 }}>
      <AppText variant="subhead">{list.title}</AppText>
      <AppText variant="caption" tone="secondary">
        {[
          isListDone(list) ? t("todo.done") : whenText(listAsTodo(list)),
          list.items.length > 0
            ? t("list.count", {
                done: String(countDone(list.items)),
                count: String(list.items.length),
              })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </AppText>
      <ListItems
        list={list}
        items={shown}
        userId={userId}
        onLongPress={onLongPress}
      />
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        delayLongPress={280}
        onLongPress={onLongPress}
        onPress={onOpen}
        style={({ pressed }) => ({ paddingTop: spacing.sm, opacity: pressed ? 0.6 : 1 })}
      >
        <AppText variant="footnote" weight="600" tone="primary">
          {hidden > 0 ? t("list.openMore", { count: String(hidden) }) : t("list.open")}
        </AppText>
      </Pressable>
    </View>
  );
}
