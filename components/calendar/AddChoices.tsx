import { ChoiceRow, formatDateRange } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useIsKid } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { OverrideRange } from "@/lib/calendar/overrideRange";
import { useLanguage } from "@/lib/i18n";
import React from "react";

/**
 * What can be added, in the one order it has everywhere: on Home, for the days
 * picked in the calendar, on a day, and at the top of the form itself.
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

/**
 * A child's own account neither changes the schedule nor adds costs, and both
 * without children there is no schedule to change. Costs can also be shared with
 * others, once `shared_costs.sql` has been run.
 */
export const getAddChoices = (
  isKid: boolean,
  hasChildren: boolean,
  hasCustody: boolean,
  canShareCosts: boolean,
) =>
  ADD_CHOICES.filter(({ kind }) => hasCustody || kind !== "responsibility").filter(
    ({ kind }) =>
      (!isKid && (hasChildren || (canShareCosts && kind === "cost"))) ||
      kind === "event" ||
      kind === "todo",
  );

/** What can be added to a day or several. */
export function DayChoices({
  range,
  onChoose,
}: {
  range: OverrideRange;
  onChoose: (kind: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const isKid = useIsKid();
  const { hasCustody } = useHousehold();
  const { data: user } = useCurrentUser();
  const { data: children } = useChildren(user?.id);
  const { canShareCosts } = useSharedCosts(user?.id);
  return (
    <ChoiceRow
      choices={getAddChoices(isKid, children?.length !== 0, hasCustody, canShareCosts).map(({ kind, icon, label }) => ({
        key: kind,
        icon,
        label: t(label),
        hint: formatDateRange(range),
        onPress: () => onChoose(kind),
      }))}
    />
  );
}
