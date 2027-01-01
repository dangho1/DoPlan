import { ReadAs } from "@/components/ReadAs";
import { AppText, DateField, Field, Segmented } from "@/components/ui";
import { useReadText } from "@/hooks/useReadText";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import {
  addDays,
  daysBetween,
  hasDueDate,
  NO_DUE_DATE,
  planTodoReminders,
  REMINDER_HOUR,
  suggestStart,
  type TodoStatus,
} from "@/lib/todos";
import React, { useState } from "react";
import { View } from "react-native";

const DEFAULT_DAYS_AHEAD = 7;

/**
 * What has to be done, when and notes: the same questions, in the same order,
 * for a to-do of your own, for a child, on a shared list and from a chat.
 */
export function useTodoFields({
  initial,
  initialDue,
  initialStart,
  status = "open",
}: {
  /** What it says now; leave out to add. */
  initial?: { title: string; notes: string | null; start_date: string; due_date: string };
  initialDue?: string;
  /** The first of several days picked in the calendar; `initialDue` is the last. */
  initialStart?: string;
  status?: TodoStatus;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const today = formatLocalDateKey(new Date());
  const [title, setTitle] = useState(initial?.title ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const usesPickedDays = !!initialStart && !!initialDue && initialDue >= today;
  const initialDays = initial && hasDueDate(initial) ? initial : undefined;
  // Only what has a day already starts with one: picked in the calendar, or saved.
  const [isDated, setIsDated] = useState(
    initial ? !!initialDays : usesPickedDays || (!!initialDue && initialDue > today),
  );
  const [due, setDue] = useState(
    initialDays?.due_date ??
      (initialDue && (usesPickedDays || initialDue > today)
        ? initialDue
        : addDays(today, DEFAULT_DAYS_AHEAD)),
  );
  // Until a start day is picked by hand it follows the due day.
  const [ownStart, setOwnStart] = useState(
    initialDays?.start_date ??
      (usesPickedDays ? (initialStart < today ? today : initialStart) : undefined),
  );
  const reading = useReadText({
    values: { isDated, due, ownStart },
    apply: (read, before) => {
      setIsDated(!!read?.days || before.isDated);
      setDue(read?.days?.to ?? before.due);
      // Several days begin on the first of them.
      setOwnStart(
        !read?.days
          ? before.ownStart
          : read.days.from === read.days.to
            ? undefined
            : read.days.from,
      );
    },
    times: false,
    repeats: false,
  });
  const planned = ownStart ?? suggestStart(due, today);
  const start = planned > due ? due : planned;
  // A start after the due day takes the due day along, just as far ahead.
  const pickStart = (day: string) => {
    setOwnStart(day);
    if (day > due) setDue(addDays(day, daysBetween(start, due)));
  };

  const reminderDays = planTodoReminders(
    { start_date: start, due_date: due, status },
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
    values: {
      title: reading.read?.name ?? title.trim(),
      notes: notes.trim() || null,
      start_date: isDated ? start : initial && !initialDays ? initial.start_date : today,
      due_date: isDated ? due : NO_DUE_DATE,
    },
    /** `whoIsReminded` is a line about who the reminders go to. A list has a name instead. */
    renderFields: ({
      whoIsReminded,
      afterTitle,
      isList = false,
    }: { whoIsReminded?: string; afterTitle?: React.ReactNode; isList?: boolean } = {}) => (
      <>
        <Field
          label={t(isList ? "list.name" : "todo.what")}
          value={title}
          onChangeText={(text) => {
            setTitle(text);
            if (!initial) reading.onChangeText(text);
          }}
          placeholder={t(isList ? "list.namePlaceholder" : "todo.whatPlaceholder")}
          autoCapitalize="sentences"
          maxLength={120}
          containerStyle={reading.read ? { marginBottom: 0 } : undefined}
        />
        <ReadAs read={reading.read} onDismiss={reading.dismiss} />
        {afterTitle}
        <View style={{ marginBottom: spacing.sm }}>
          <Segmented
            options={[
              { value: "undated", label: t("todo.undated") },
              { value: "dated", label: t("todo.dated") },
            ]}
            value={isDated ? "dated" : "undated"}
            onChange={(value) => setIsDated(value === "dated")}
          />
        </View>
        {isDated ? (
          <>
            <DateField label={t("todo.start")} value={start} onChange={pickStart} />
            <DateField
              label={t("todo.due")}
              value={due}
              onChange={setDue}
              minimumDate={initial ? undefined : new Date()}
            />
          </>
        ) : null}
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {!isDated
            ? t("todo.undatedHint")
            : reminderDays.length > 0
              ? [t("todo.reminders", { days: reminderDays.join(" · ") }), whoIsReminded]
                  .filter(Boolean)
                  .join("\n")
              : t("todo.noReminders")}
        </AppText>
        <Field
          label={t("todo.notes")}
          opens="links"
          value={notes}
          onChangeText={setNotes}
          placeholder={t("todo.notesPlaceholder")}
          multiline
          maxLength={2000}
          style={{ minHeight: 72, textAlignVertical: "top" }}
          containerStyle={{ marginBottom: 0 }}
        />
      </>
    ),
  };
}
