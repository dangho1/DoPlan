import { useChildren } from "@/hooks/queries/useChildren";
import {
  familyCalendarQuery,
  type FamilyCalendarData,
  type FamilyGuardian,
} from "@/hooks/queries/useFamilyCalendar";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { useHousehold } from "@/hooks/useHousehold";
import { OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { useLanguage } from "@/lib/i18n";
import { listHandovers } from "@/lib/packing";
import { useQueries } from "@tanstack/react-query";

export const PACKING_DAYS_AHEAD = 28;

/** Who takes over, as it reads after "to". */
export const ownerName = (
  owner: string,
  userId: string | undefined,
  guardians: readonly FamilyGuardian[],
  formerPeople: Record<string, string>,
  t: ReturnType<typeof useLanguage>["t"],
) =>
  owner === userId
    ? t("custody.you")
    : owner.startsWith(OTHER_PREFIX)
      ? owner.slice(OTHER_PREFIX.length)
      : guardians.find(({ id }) => id === owner)?.name.trim() ||
        formerPeople[owner] ||
        t("child.guardian");

/** The custody the calendar shows too: the rest is only kept for whoever goes back to living apart. */
export const shownCustody = (
  data: FamilyCalendarData | undefined,
  { hasCustody, mayHaveCustody }: Pick<ReturnType<typeof useHousehold>, "hasCustody" | "mayHaveCustody">,
) => {
  if (!data) return null;
  const isShown = (row: { child_id: string }) => hasCustody && mayHaveCustody(row.child_id);
  return {
    schedules: data.custodySchedules.filter(isShown),
    overrides: data.overrides.filter(isShown),
  };
};

/** The handovers of the coming weeks for all the children, and who takes over. */
export function useUpcomingHandovers(userId: string | undefined) {
  const { t } = useLanguage();
  const formerPeople = useFormerPeople();
  const household = useHousehold();
  const children = useChildren(userId);
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + PACKING_DAYS_AHEAD);
  const months = [now];
  if (last.getMonth() !== now.getMonth()) months.push(last);
  // From late January, four weeks can reach over all of February.
  const between = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  if (between.getMonth() !== last.getMonth() && between < last) months.push(between);

  const calendars = useQueries({
    queries: months.map((month) => familyCalendarQuery(userId, undefined, month)),
  });
  const byMonth = new Map<number, FamilyCalendarData>();
  calendars.forEach(({ data }, index) => {
    if (data) byMonth.set(months[index].getMonth(), data);
  });
  const guardians = [...byMonth.values()].flatMap((data) => data.guardians);

  const handovers = listHandovers({
    children: children.data ?? [],
    now,
    daysAhead: PACKING_DAYS_AHEAD,
    custodyOn: (day) => shownCustody(byMonth.get(day.getMonth()), household),
  }).map((handover) => ({
    ...handover,
    who: handover.owners.map((owner) => ownerName(owner, userId, guardians, formerPeople, t)).join(", "),
  }));

  const queries = [children, ...calendars];
  return {
    children: children.data ?? [],
    handovers,
    isPending: queries.some((query) => query.isPending),
    /** Something is missing, and not only old. */
    isError: queries.some((query) => query.isError && !query.data),
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}
