import { AppText, Button, showToast } from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { askAboutWaitingRow } from "@/hooks/queries/useOutbox";
import { useTodoActions } from "@/hooks/queries/useTodos";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { daysBetween, todosTogether, type Todo, type TodoStatus } from "@/lib/todos";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { TodoSheet } from "./TodoSheet";

/**
 * To-dos to tick off, start or open. Everyone who shares the child sees the
 * same. One for several people is one line, and is ticked off for all of them.
 */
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
  const [editing, setEditing] = useState<{ todo: Todo; together: Todo[]; visible: boolean } | null>(null);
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

  const kidOf = useKidChildIds();
  /** A child ticks off what others have added, but does not change it. */
  const mayEdit = (todo: Todo) =>
    !todo.child_id || todo.created_by === user?.id || !kidOf.includes(todo.child_id);

  const byName = (todo: Todo) =>
    todo.status_by === user?.id
      ? t("todo.you")
      : guardians[todo.child_id ?? ""]?.find(({ userId }) => userId === todo.status_by)?.name ||
        t("child.guardian");

  /** Said only when somebody who shares the child does not see it. */
  const seenBy = (together: Todo[]) => {
    const shared = together.filter(({ child_id }) => child_id !== null);
    if (shared.every(({ visible_to }) => visible_to === null)) return "";
    const names = [
      ...new Set(
        shared.flatMap(({ child_id, visible_to }) =>
          (guardians[child_id ?? ""] ?? [])
            .filter(({ userId }) => userId !== user?.id && (visible_to?.includes(userId) ?? true))
            .map(({ name }) => name || t("child.guardian")),
        ),
      ),
    ];
    return ` · ${names.length === 0 ? t("todo.seenByMe") : t("todo.seenBy", { names: names.join(", ") })}`;
  };

  const setStatus = (together: Todo[], status: TodoStatus) =>
    change.mutate(
      together.map(({ id }) => ({ id, patch: { status } })),
      { onError: () => Alert.alert(t("common.error"), t("common.tryAgain")) },
    );

  return (
    <>
      {todosTogether(todos).map((together) => {
        // They differ in who they are for, and so in who else has seen them.
        const left = together.filter(({ status }) => status !== "done");
        const done = left.length === 0;
        const rows = done ? together : left;
        const todo =
          rows.find(({ status }) => status === "started") ??
          rows.find(({ child_id }) => child_id !== null) ??
          rows[0];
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
              onPress={() => setStatus(rows, done ? "open" : "done")}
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
              disabled={!mayEdit(todo)}
              onPress={() =>
                todo.waiting
                  ? askAboutWaitingRow(together.map(({ id }) => id), todo.title)
                  : setEditing({ todo, together, visible: true })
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
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 5 }}>
                {together.map(({ id, child_id, status }) => {
                  const child = children.find((item) => item.id === child_id);
                  return (
                    <React.Fragment key={id}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor:
                            child_id === null
                              ? myColor || colors.primary
                              : getChildCalendarColor(child_id, child?.color),
                        }}
                      />
                      <AppText
                        variant="footnote"
                        tone="secondary"
                        style={{
                          marginRight: 4,
                          // Done for this one, but not for the others.
                          textDecorationLine: status === "done" && !done ? "line-through" : "none",
                        }}
                      >
                        {child_id === null ? t("personal.me") : child?.name.trim()}
                      </AppText>
                    </React.Fragment>
                  );
                })}
                <AppText variant="footnote" tone="secondary" numberOfLines={2} style={{ flexShrink: 1 }}>
                  {todo.due_date === underDay ? "" : "· "}
                  {todo.due_date === underDay ? null : done ? (
                    todo.child_id === null ? t("todo.done") : t("todo.doneBy", { name: byName(todo) })
                  ) : (
                    <AppText
                      variant="footnote"
                      tone={days < 0 ? "danger" : "secondary"}
                      style={days >= 0 && days <= 1 ? { color: colors.warning } : undefined}
                    >
                      {whenText(todo)}
                    </AppText>
                  )}
                  {todo.status === "started" &&
                  todo.child_id !== null &&
                  !(underDay && todo.status_by === user?.id)
                    ? `${todo.due_date === underDay ? "" : " "}· ${t("todo.startedBy", { name: byName(todo) })}`
                    : ""}
                  {seenBy(together)}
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
                  setStatus(rows, begin ? "started" : "open");
                  if (begin) showToast(t("todo.beginUndo"));
                }}
              />
            ) : null}
          </View>
        );
      })}
      {editing ? (
        <TodoSheet
          key={editing.together[0].id}
          todo={editing.todo}
          together={editing.together}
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
