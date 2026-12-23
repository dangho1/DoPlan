import { AppText, Button, Card, IconButton } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useTodos } from "@/hooks/queries/useTodos";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { groupTodos } from "@/lib/todos";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";
import { TodoRows } from "./TodoRows";
import { TodoSheet } from "./TodoSheet";

const SHOWN = 4;

/** On Home: what to work on now, and the way to the whole list. */
export function TodoCard({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const router = useRouter();
  const { data: children = [] } = useChildren(userId);
  const { todos, unavailable } = useTodos(userId);
  const [adding, setAdding] = useState({ key: 0, visible: false });
  if (!userId) return null;

  const { now, later } = groupTodos(todos, formatLocalDateKey(new Date()));
  const hidden = Math.max(now.length - SHOWN, 0) + later.length;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <AppText variant="subhead">{t("todo.title")}</AppText>
        <IconButton
          icon="add"
          label={t("todo.new")}
          onPress={() => setAdding(({ key }) => ({ key: key + 1, visible: true }))}
        />
      </View>
      {now.length === 0 ? (
        <AppText variant="footnote" tone="muted">
          {t(unavailable ? "todo.unavailable" : "todo.nothingNow")}
        </AppText>
      ) : (
        <TodoRows todos={now.slice(0, SHOWN)} />
      )}
      <Button
        label={hidden > 0 ? t("todo.showAllMore", { count: String(hidden) }) : t("todo.showAll")}
        variant="ghost"
        size="sm"
        onPress={() => router.push("/todos")}
        style={{ marginTop: spacing.sm }}
      />
      {adding.key > 0 ? (
        <TodoSheet
          key={adding.key}
          childOptions={children}
          visible={adding.visible}
          onClose={() => setAdding(({ key }) => ({ key, visible: false }))}
        />
      ) : null}
    </Card>
  );
}
