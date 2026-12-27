import { useChildren } from "@/hooks/queries/useChildren";
import {
  familyCalendarQuery,
  type FamilyCalendarData,
  type FamilyGuardian,
} from "@/hooks/queries/useFamilyCalendar";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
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

/** The handovers of the coming weeks for all the children, and who takes over. */
export function useUpcomingHandovers(userId: string | undefined) {
  const { t } = useLanguage();
  const formerPeople = useFormerPeople();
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
    custodyOn: (day) => {
      const data = byMonth.get(day.getMonth());
      return data ? { schedules: data.custodySchedules, overrides: data.overrides } : null;
    },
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
    isRefetching: queries.some((query) => query.isRefetching),
    refetch: () => Promise.all(queries.map((query) => query.refetch())),
  };
}
