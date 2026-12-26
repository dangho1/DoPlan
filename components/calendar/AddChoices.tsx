import { ChoiceRow, formatDateRange } from "@/components/ui";
import { useIsKid } from "@/hooks/queries/useKids";
import type { OverrideRange } from "@/lib/calendar/overrideRange";
import { useLanguage } from "@/lib/i18n";
import React from "react";

/**
 * What can be added, in the one order it has everywhere: on Home (without
 * costs), for the days picked in the calendar, on a day, and at the top of the form.
 */
const ADD_CHOICES = [
  { kind: "event", icon: "calendar-outline", label: "calendar.event" },
  {
    kind: "responsibility",
    icon: "swap-horizontal",
    label: "custody.changeResponsibility",
  },
  { kind: "todo", icon: "checkbox-outline", label: "todo.title" },
  { kind: "cost", icon: "wallet-outline", label: "calendar.cost" },
] as const;

export type AddFormKind = (typeof ADD_CHOICES)[number]["kind"];

/** A child's own account neither changes the schedule nor adds costs. */
export const getAddChoices = (isKid: boolean) =>
  ADD_CHOICES.filter(
    ({ kind }) => !isKid || kind === "event" || kind === "todo",
  );

/** What can be added to a day or several. */
export function DayChoices({
  range,
  leaveOut,
  onChoose,
}: {
  range: OverrideRange;
  leaveOut?: AddFormKind;
  onChoose: (kind: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const isKid = useIsKid();
  return (
    <ChoiceRow
      choices={getAddChoices(isKid)
        .filter(({ kind }) => kind !== leaveOut)
        .map(({ kind, icon, label }) => ({
          key: kind,
          icon,
          label: t(label),
          hint: formatDateRange(range),
          onPress: () => onChoose(kind),
        }))}
    />
  );
}
