import { AppText, DateField, Field } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import {
  addDays,
  daysBetween,
  planTodoReminders,
  REMINDER_HOUR,
  suggestStart,
  type TodoStatus,
} from "@/lib/todos";
import React, { useState } from "react";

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
  const [due, setDue] = useState(
    initial?.due_date ??
      (initialDue && (usesPickedDays || initialDue > today)
        ? initialDue
        : addDays(today, DEFAULT_DAYS_AHEAD)),
  );
  // Until a start day is picked by hand it follows the due day.
  const [ownStart, setOwnStart] = useState(
    initial?.start_date ??
      (usesPickedDays ? (initialStart < today ? today : initialStart) : undefined),
  );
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
      title: title.trim(),
      notes: notes.trim() || null,
      start_date: start,
      due_date: due,
    },
    /** `whoIsReminded` is a line about who the reminders go to. */
    renderFields: ({
      whoIsReminded,
      afterTitle,
    }: { whoIsReminded?: string; afterTitle?: React.ReactNode } = {}) => (
      <>
        <Field
          label={t("todo.what")}
          value={title}
          onChangeText={setTitle}
          placeholder={t("todo.whatPlaceholder")}
          autoCapitalize="sentences"
          maxLength={120}
        />
        {afterTitle}
        <DateField label={t("todo.start")} value={start} onChange={pickStart} />
        <DateField
          label={t("todo.due")}
          value={due}
          onChange={setDue}
          minimumDate={initial ? undefined : new Date()}
        />
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {reminderDays.length > 0
            ? [t("todo.reminders", { days: reminderDays.join(" · ") }), whoIsReminded]
                .filter(Boolean)
                .join("\n")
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
      </>
    ),
  };
}
