import { AppText, Button, Chip, DateField, Field, showToast } from "@/components/ui";
import { isTodosMissing, useTodoActions, useTodos } from "@/hooks/queries/useTodos";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { newId } from "@/lib/outbox";
import {
  addDays,
  daysBetween,
  planTodoMove,
  planTodoReminders,
  REMINDER_HOUR,
  suggestStart,
  visibleToOf,
  type Todo,
} from "@/lib/todos";
import React, { useRef, useState } from "react";
import { Alert, useWindowDimensions, View } from "react-native";

type ChildOption = { id: string; name: string };

const DEFAULT_DAYS_AHEAD = 7;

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
}): { body: React.ReactNode; footer: React.ReactNode } {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const { data: user } = useCurrentUser();
  const { unavailable } = useTodos(user?.id);
  const { add, change, move, remove } = useTodoActions(user?.id);

  const today = formatLocalDateKey(new Date());
  const [title, setTitle] = useState(todo?.title ?? "");
  const [notes, setNotes] = useState(todo?.notes ?? "");
  const currentIds = together.map(({ child_id }) => child_id ?? PERSONAL_ID);
  const [pickedIds, setPickedIds] = useState<string[]>(
    todo ? currentIds : [...initialChildIds],
  );
  const newIds = useRef<Record<string, string>>({});
  const usesPickedDays = !!initialStart && !!initialDue && initialDue >= today;
  const [due, setDue] = useState(
    todo?.due_date ??
      (initialDue && (usesPickedDays || initialDue > today)
        ? initialDue
        : addDays(today, DEFAULT_DAYS_AHEAD)),
  );
  // Until a start day is picked by hand it follows the due day.
  const [ownStart, setOwnStart] = useState(
    todo?.start_date ??
      (usesPickedDays ? (initialStart < today ? today : initialStart) : undefined),
  );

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
  const planned = ownStart ?? suggestStart(due, today);
  const start = planned > due ? due : planned;
  // A start after the due day takes the due day along, just as far ahead.
  const pickStart = (day: string) => {
    setOwnStart(day);
    if (day > due) setDue(addDays(day, daysBetween(start, due)));
  };
  const busy = add.isPending || change.isPending || move.isPending || remove.isPending;

  const failed = (error: unknown) =>
    isTodosMissing(error)
      ? Alert.alert(t("todo.unavailable"), t("todo.unavailableBody"))
      : Alert.alert(t("common.error"), t("common.tryAgain"));

  const save = () => {
    if (!title.trim()) {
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
    const input = {
      title: title.trim(),
      notes: notes.trim() || null,
      start_date: start,
      due_date: due,
    };
    if (todo) {
      const plan = planTodoMove(currentIds, childIds);
      const rowsOf = (ids: string[]) =>
        together.filter(({ child_id }) => ids.includes(child_id ?? PERSONAL_ID));
      const kept = rowsOf(plan.keep).map(({ id, child_id }) => ({
        id,
        patch:
          pickedHidden && mayChooseWho && child_id
            ? { ...input, visible_to: visibleToFor(child_id) }
            : input,
      }));
      if (plan.add.length + plan.remove.length > 0) {
        move.mutate(
          {
            todo,
            patch: input,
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
      change.mutate(kept, { onSuccess: onDone, onError: failed });
      return;
    }
    add.mutate(
      {
        todo: input,
        childIds,
        visibleTo: Object.fromEntries(childIds.map((id) => [id, visibleToFor(id)])),
      },
      {
        onSuccess: (result) => {
          onDone();
          showToast(t(result === "queued" ? "offline.waiting" : "todo.saved"));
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
        onPress: () => remove.mutate(together.map(({ id }) => id), { onSuccess: onDone, onError: failed }),
      },
    ]);

  const reminderDays = planTodoReminders(
    { start_date: start, due_date: due, status: todo?.status ?? "open" },
    () => "unknown",
    new Date(),
  ).map(({ day, at }) => {
    const date = parseLocalDateInput(day)?.toLocaleDateString(getLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    return at.getHours() === REMINDER_HOUR ? date : `${date} ${at.getHours()}:00`;
  });

  return {
    footer: <Button label={t(todo ? "common.save" : "todo.add")} loading={busy} onPress={save} />,
    body: (
      // Tall enough that the sheet stays put when a choice adds or removes rows.
      <View style={{ minHeight: Math.min(windowHeight * 0.72, 640) }}>
        {options.length > 1 ? (
          <View style={{ marginBottom: spacing.lg }}>
            <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
              {t("todo.forWhom")}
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
          <View style={{ marginBottom: spacing.lg }}>
            <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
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

        <Field
          label={t("todo.what")}
          value={title}
          onChangeText={setTitle}
          placeholder={t("todo.whatPlaceholder")}
          autoCapitalize="sentences"
          maxLength={120}
        />

        <DateField label={t("todo.start")} value={start} onChange={pickStart} />

        <DateField
          label={t("todo.due")}
          value={due}
          onChange={setDue}
          minimumDate={todo ? undefined : new Date()}
        />

        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.lg }}>
          {reminderDays.length > 0
            ? `${t("todo.reminders", { days: reminderDays.join(" · ") })}${onlyMine ? "" : `\n${t(someHidden ? "todo.whoIsRemindedSome" : "todo.whoIsReminded")}`}`
            : t("todo.noReminders")}
        </AppText>

        <Field
          label={t("todo.notes")}
          value={notes}
          onChangeText={setNotes}
          placeholder={t("todo.notesPlaceholder")}
          multiline
          maxLength={2000}
          style={{ minHeight: 72, textAlignVertical: "top" }}
          containerStyle={{ marginBottom: 0 }}
        />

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
