import { AppText, Button, showToast } from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { askAboutWaitingRow } from "@/hooks/queries/useOutbox";
import { useTodoActions } from "@/hooks/queries/useTodos";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { daysBetween, type Todo, type TodoStatus } from "@/lib/todos";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { TodoSheet } from "./TodoSheet";

/** To-dos to tick off, start or open. Everyone who shares the child sees the same. */
export function TodoRows({
  todos,
  framed = false,
  underDay,
}: {
  todos: readonly Todo[];
  /** Draws each in a box, like the events of a day. */
  framed?: boolean;
  /** Listed under this day: no need to say when it is due, or to begin it. */
  underDay?: string;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const { change } = useTodoActions(user?.id);
  const [editing, setEditing] = useState<{ todo: Todo; visible: boolean } | null>(null);
  const today = formatLocalDateKey(new Date());

  const shortDay = (day: string) =>
    parseLocalDateInput(day)?.toLocaleDateString(getLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    }) ?? day;

  const whenText = (todo: Todo) => {
    const days = daysBetween(today, todo.due_date);
    if (days < 0) return t(days === -1 ? "todo.lateOne" : "todo.late", { count: String(-days) });
    if (days === 0) return t("todo.dueToday");
    if (days === 1) return t("todo.dueTomorrow");
    if (todo.start_date > today && todo.status === "open") {
      return t("todo.startsOn", { date: shortDay(todo.start_date), due: shortDay(todo.due_date) });
    }
    return t("todo.daysLeft", { count: String(days) });
  };

  const myColor = Object.values(guardians)
    .flat()
    .find(({ userId }) => userId === user?.id)?.color;

  const byName = (todo: Todo) =>
    todo.status_by === user?.id
      ? t("todo.you")
      : guardians[todo.child_id ?? ""]?.find(({ userId }) => userId === todo.status_by)?.name ||
        t("child.guardian");

  /** Said only when somebody who shares the child does not see it. */
  const seenBy = (todo: Todo) => {
    if (todo.child_id === null || todo.visible_to === null) return "";
    const names = (guardians[todo.child_id] ?? [])
      .filter(({ userId }) => userId !== user?.id && todo.visible_to?.includes(userId))
      .map(({ name }) => name || t("child.guardian"));
    return ` · ${names.length === 0 ? t("todo.seenByMe") : t("todo.seenBy", { names: names.join(", ") })}`;
  };

  const setStatus = (todo: Todo, status: TodoStatus) =>
    change.mutate(
      { id: todo.id, patch: { status } },
      { onError: () => Alert.alert(t("common.error"), t("common.tryAgain")) },
    );

  return (
    <>
      {todos.map((todo) => {
        const child = children.find(({ id }) => id === todo.child_id);
        const done = todo.status === "done";
        const days = daysBetween(today, todo.due_date);
        return (
          <View
            key={todo.id}
            style={[
              { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: underDay ? 44 : 52 },
              framed && {
                paddingHorizontal: spacing.sm,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: done, disabled: !!todo.waiting }}
              accessibilityLabel={`${t("todo.markDone")}: ${todo.title}`}
              disabled={todo.waiting}
              hitSlop={8}
              onPress={() => setStatus(todo, done ? "open" : "done")}
              style={{ padding: 4, opacity: todo.waiting ? 0.4 : 1 }}
            >
              <Ionicons
                name={done ? "checkmark-circle" : "ellipse-outline"}
                size={26}
                color={done ? colors.success : colors.inkTertiary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                todo.waiting
                  ? askAboutWaitingRow(todo.id, todo.title)
                  : setEditing({ todo, visible: true })
              }
              style={({ pressed }) => ({
                flex: 1,
                paddingVertical: underDay ? 4 : spacing.sm,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <AppText
                variant="callout"
                weight="600"
                numberOfLines={2}
                tone={done ? "secondary" : "default"}
                style={done ? { textDecorationLine: "line-through" } : undefined}
              >
                {todo.title}
              </AppText>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor:
                      todo.child_id === null
                        ? myColor || colors.primary
                        : getChildCalendarColor(todo.child_id, child?.color),
                  }}
                />
                <AppText variant="caption" tone="secondary" numberOfLines={2} style={{ flexShrink: 1 }}>
                  {todo.child_id === null ? t("personal.me") : child?.name.trim()}
                  {todo.due_date === underDay ? "" : " · "}
                  {todo.due_date === underDay ? null : done ? (
                    todo.child_id === null ? t("todo.done") : t("todo.doneBy", { name: byName(todo) })
                  ) : (
                    <AppText
                      variant="caption"
                      tone={days < 0 ? "danger" : "secondary"}
                      style={days >= 0 && days <= 1 ? { color: colors.warning } : undefined}
                    >
                      {whenText(todo)}
                    </AppText>
                  )}
                  {todo.status === "started" && todo.child_id !== null
                    ? ` · ${t("todo.startedBy", { name: byName(todo) })}`
                    : ""}
                  {seenBy(todo)}
                  {todo.waiting ? ` · ${t("offline.waiting")}` : ""}
                </AppText>
              </View>
            </Pressable>
            {!done && !todo.waiting && !underDay ? (
              <Button
                label={t(todo.status === "started" ? "todo.started" : "todo.begin")}
                icon={todo.status === "started" ? "checkmark" : undefined}
                accessibilityLabel={
                  todo.status === "started"
                    ? `${t("todo.beginRegret")}: ${todo.title}`
                    : `${t("todo.begin")}: ${todo.title}`
                }
                size="sm"
                variant={todo.status === "started" ? "ghost" : "secondary"}
                fullWidth={false}
                style={{ alignSelf: "center" }}
                onPress={() => {
                  const begin = todo.status === "open";
                  setStatus(todo, begin ? "started" : "open");
                  if (begin) showToast(t("todo.beginUndo"));
                }}
              />
            ) : null}
          </View>
        );
      })}
      {editing ? (
        <TodoSheet
          key={editing.todo.id}
          todo={editing.todo}
          childOptions={children}
          visible={editing.visible}
          onClose={() => {
            setEditing({ ...editing, visible: false });
            // Unmounted once it has slid away, so it opens with fresh values.
            setTimeout(
              () => setEditing((current) => (current?.visible ? current : null)),
              600,
            );
          }}
        />
      ) : null}
    </>
  );
}
