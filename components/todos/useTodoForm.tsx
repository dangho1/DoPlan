import { AppText, Button, Chip, showToast } from "@/components/ui";
import { isTodosMissing, useTodoActions, useTodos } from "@/hooks/queries/useTodos";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { alertNotSaved } from "@/lib/alertNotSaved";
import { useLanguage } from "@/lib/i18n";
import { newId } from "@/lib/outbox";
import { beforeChange, removeWithUndo, undoAdded } from "@/lib/undoable";
import { planTodoMove, visibleToOf, type Todo } from "@/lib/todos";
import React, { useRef, useState } from "react";
import { Alert, View } from "react-native";
import { useTodoFields } from "./useTodoFields";

type ChildOption = { id: string; name: string };

/** The to-do form, for a sheet of its own or as a part of the calendar's. */
export function useTodoForm({
  todo,
  together = todo ? [todo] : [],
  childOptions,
  initialChildIds = [],
  initialDue,
  initialStart,
  offerPersonal = true,
  onDone,
}: {
  /** The one to change; leave out to add. */
  todo?: Todo;
  /** All of the rows, `todo` among them, when it is for several. */
  together?: readonly Todo[];
  childOptions: readonly ChildOption[];
  initialChildIds?: readonly string[];
  initialDue?: string;
  /** The first of several days picked in the calendar; `initialDue` is the last. */
  initialStart?: string;
  /** Whether it can be for yourself. */
  offerPersonal?: boolean;
  onDone: () => void;
}): {
  body: React.ReactNode;
  footer: React.ReactNode;
  /** Who it is for, yourself as `PERSONAL_ID`. */
  childIds: string[];
  setChildIds: (ids: string[]) => void;
} {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { unavailable } = useTodos(user?.id);
  const { add, change, move } = useTodoActions(user?.id);

  const { values, renderFields } = useTodoFields({
    initial: todo,
    initialDue,
    initialStart,
    status: todo?.status,
  });
  const currentIds = together.map(({ child_id }) => child_id ?? PERSONAL_ID);
  const [pickedIds, setPickedIds] = useState<string[]>(
    todo ? currentIds : [...initialChildIds],
  );
  const newIds = useRef<Record<string, string>>({});

  const options = [
    ...childOptions,
    ...(offerPersonal ? [{ id: PERSONAL_ID, name: t("personal.me") }] : []),
  ];
  const childIds = !todo && options.length === 1 ? [options[0].id] : pickedIds;
  const allPicked = options.every(({ id }) => childIds.includes(id));
  // What only concerns yourself does not depend on who has the child.
  const onlyMine = childIds.length === 1 && childIds[0] === PERSONAL_ID;
  const { data: guardians } = useChildGuardians(childOptions.map((child) => child.id));
  const removedFrom =
    childIds.length > 0
      ? options.filter(({ id }) => currentIds.includes(id) && !childIds.includes(id))
      : [];
  /** Everyone else who shares one of the children it is for. */
  const others = [
    ...new Map(
      childIds
        .flatMap((id) => guardians?.[id] ?? [])
        .filter(({ userId }) => userId !== user?.id)
        .map((guardian) => [guardian.userId, guardian]),
    ).values(),
  ];
  const [pickedHidden, setPickedHidden] = useState<string[] | null>(null);
  const hidden =
    pickedHidden ??
    together.flatMap(({ child_id, visible_to }) =>
      child_id && visible_to
        ? (guardians?.[child_id] ?? [])
            .map(({ userId }) => userId)
            .filter((id) => !visible_to.includes(id))
        : [],
    );
  const someHidden = others.some(({ userId }) => hidden.includes(userId));
  const mayChooseWho = together.every(({ created_by }) => created_by === user?.id);
  const visibleToFor = (childId: string) =>
    user && guardians?.[childId]
      ? visibleToOf(guardians[childId].map(({ userId }) => userId), hidden, user.id)
      : null;
  const busy = add.isPending || change.isPending || move.isPending;

  const failed = (error: unknown) =>
    isTodosMissing(error)
      ? Alert.alert(t("todo.unavailable"), t("todo.unavailableBody"))
      : alertNotSaved(error);

  const save = () => {
    if (!values.title) {
      Alert.alert(t("todo.titleMissing"));
      return;
    }
    if (childIds.length === 0) {
      Alert.alert(t("todo.childMissing"));
      return;
    }
    if (unavailable) {
      Alert.alert(t("todo.unavailable"), t("todo.unavailableBody"));
      return;
    }
    if (todo) {
      const plan = planTodoMove(currentIds, childIds);
      const rowsOf = (ids: string[]) =>
        together.filter(({ child_id }) => ids.includes(child_id ?? PERSONAL_ID));
      const kept = rowsOf(plan.keep).map(({ id, child_id }) => ({
        id,
        patch:
          pickedHidden && mayChooseWho && child_id
            ? { ...values, visible_to: visibleToFor(child_id) }
            : values,
      }));
      if (plan.add.length + plan.remove.length > 0) {
        move.mutate(
          {
            todo,
            patch: values,
            keep: kept,
            remove: rowsOf(plan.remove).map(({ id }) => id),
            add: plan.add.map((childId) => ({
              id: (newIds.current[childId] ??= newId()),
              childId,
              visibleTo: visibleToFor(childId),
            })),
          },
          { onSuccess: onDone, onError: failed },
        );
        return;
      }
      void beforeChange(
        "todos",
        kept.map(({ id }) => id),
        [
          "title",
          "notes",
          "start_date",
          "due_date",
          ...(kept.some(({ patch }) => "visible_to" in patch) ? ["visible_to"] : []),
        ],
      ).then((undo) =>
        change.mutate(kept, {
          onSuccess: () => {
            onDone();
            showToast(t("common.saved"), undo);
          },
          onError: failed,
        }),
      );
      return;
    }
    add.mutate(
      {
        todo: values,
        childIds,
        visibleTo: Object.fromEntries(childIds.map((id) => [id, visibleToFor(id)])),
      },
      {
        onSuccess: ({ result, ids }) => {
          onDone();
          showToast(
            t(result === "queued" ? "offline.saved" : "todo.saved"),
            undoAdded([{ table: "todos", ids }]),
          );
        },
        onError: failed,
      },
    );
  };

  const askToRemove = () =>
    Alert.alert(t("todo.removeTitle"), t("todo.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          try {
            removeWithUndo("todos", together.map(({ id }) => id));
            onDone();
          } catch (error) {
            failed(error);
          }
        },
      },
    ]);

  return {
    childIds,
    setChildIds: setPickedIds,
    footer: <Button label={t(todo ? "common.save" : "todo.add")} loading={busy} onPress={save} />,
    body: (
      <View>
        {options.length > 1 ? (
          <View style={{ marginBottom: spacing.sm }}>
            <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
              {t("personal.who")}
            </AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              <Chip
                label={t("calendar.allChildren")}
                selected={allPicked}
                onPress={() => setPickedIds(allPicked ? [] : options.map(({ id }) => id))}
              />
              {options.map((child) => (
                <Chip
                  key={child.id}
                  label={child.name.trim()}
                  selected={childIds.includes(child.id)}
                  onPress={() =>
                    setPickedIds((ids) =>
                      ids.includes(child.id)
                        ? ids.filter((id) => id !== child.id)
                        : [...ids, child.id],
                    )
                  }
                />
              ))}
            </View>
            {childIds.includes(PERSONAL_ID) ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
                {t("todo.mineHint")}
              </AppText>
            ) : null}
            {removedFrom.length > 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
                {t("todo.removedFrom", { names: removedFrom.map(({ name }) => name.trim()).join(", ") })}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {others.length > 0 ? (
          <View style={{ marginBottom: spacing.sm }}>
            <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
              {t("todo.whoSees")}
            </AppText>
            <View
              pointerEvents={mayChooseWho ? "auto" : "none"}
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing.sm,
                opacity: mayChooseWho ? 1 : 0.5,
              }}
            >
              {others.map(({ userId, name }) => (
                <Chip
                  key={userId}
                  label={name || t("child.guardian")}
                  selected={!hidden.includes(userId)}
                  onPress={() =>
                    setPickedHidden(
                      hidden.includes(userId)
                        ? hidden.filter((id) => id !== userId)
                        : [...hidden, userId],
                    )
                  }
                />
              ))}
            </View>
            <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
              {!mayChooseWho
                ? t("todo.whoSeesLocked")
                : others.every(({ userId }) => hidden.includes(userId))
                  ? t("todo.seenByMe")
                  : t(someHidden ? "todo.whoSeesSome" : "todo.whoSeesAll")}
            </AppText>
          </View>
        ) : null}

        {renderFields({
          whoIsReminded: onlyMine
            ? undefined
            : t(someHidden ? "todo.whoIsRemindedSome" : "todo.whoIsReminded"),
        })}

        {todo ? (
          <Button
            label={t("common.delete")}
            icon="trash-outline"
            variant="ghost"
            disabled={busy}
            onPress={askToRemove}
            style={{ marginTop: spacing.md }}
          />
        ) : null}
      </View>
    ),
  };
}
