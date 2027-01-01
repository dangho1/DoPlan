import { formerPeopleKey } from "@/hooks/queries/useFormerPeople";
import { getHandoverSummary } from "@/components/calendar/HandoverEditor";
import { useChildren } from "@/hooks/queries/useChildren";
import {
  familyCalendarQuery,
  useFamilyCalendar,
  type FamilyCalendarData,
} from "@/hooks/queries/useFamilyCalendar";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { ownerName, PACKING_DAYS_AHEAD, shownCustody } from "@/hooks/useUpcomingHandovers";
import { formatMinutes, lowerFirst } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { describePacking, itemsOn, planPackingReminders } from "@/lib/packing";
import { syncReminders, type PlannedNotification } from "@/lib/plannedNotifications";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Several changes in a row become one round. */
const WAIT_MS = 1500;

/** Keeps this phone's reminders about what to pack in step with the calendar. */
export function usePackingReminders(userId: string | undefined) {
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const { data: children } = useChildren(userId);
  const kidOf = useKidChildIds();
  const { hasCustody, mayHaveCustody } = useHousehold();
  const { dataUpdatedAt: custodyChangedAt } = useFamilyCalendar(userId, undefined, new Date());

  useEffect(() => {
    if (!userId || !children) return;
    let stopped = false;

    const plan = async () => {
      const now = new Date();
      const packing = children.map((child) => ({
        id: child.id,
        name: child.name.trim(),
        hasAny: !!child.packing_list?.length || Object.keys(child.packing_once ?? {}).length > 0,
        itemsOn: (day: string) => itemsOn(child, day),
        isMe: kidOf.includes(child.id),
      }));

      const months = new Map<number, FamilyCalendarData>();
      if (packing.some(({ hasAny }) => hasAny)) {
        const lastDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + PACKING_DAYS_AHEAD);
        for (
          let month = new Date(now.getFullYear(), now.getMonth(), 1);
          month <= lastDay;
          month = new Date(month.getFullYear(), month.getMonth() + 1, 1)
        ) {
          const query = familyCalendarQuery(userId, undefined, month);
          const data = isOffline()
            ? queryClient.getQueryData(query.queryKey)
            : await queryClient
                .fetchQuery(query)
                .catch(() => queryClient.getQueryData(query.queryKey));
          if (data) months.set(month.getMonth(), data);
        }
      }
      const guardians = [...months.values()].flatMap((data) => data.guardians);
      const formerPeople =
        queryClient.getQueryData<{ names: Record<string, string> }>(formerPeopleKey(userId))
          ?.names ?? {};
      const nameOf = (owner: string) =>
        ownerName(owner, userId, guardians, formerPeople, t);

      const planned = planPackingReminders({
        children: packing,
        userId,
        now,
        daysAhead: PACKING_DAYS_AHEAD,
        custodyOn: (day) =>
          shownCustody(months.get(day.getMonth()), { hasCustody, mayHaveCustody }),
      }).map(({ day, at, minute, rule, owners, childIds }): PlannedNotification => {
        const going = packing.filter(({ id }) => childIds.includes(id));
        const when =
          minute !== null
            ? ` ${formatMinutes(minute)}`
            : rule
              ? `, ${lowerFirst(getHandoverSummary(rule))}`
              : "";
        return {
          id: `${day}:${minute ?? ""}:${childIds.join(",")}`,
          at,
          title: t("packing.remindTitle", {
            names: going.map(({ name }) => name).join(", "),
            who: owners.map(nameOf).join(", "),
            when,
          }),
          body: t("packing.remindBody", { items: describePacking(going.map(({ name, itemsOn }) => ({ name, items: itemsOn(day) }))) ?? "" }),
          data: { target: "calendar", childId: childIds[0], date: day, info: true },
        };
      });
      if (!stopped) await syncReminders("packing", planned);
    };

    const timer = setTimeout(
      () => void plan().catch((error) => console.warn("[packing] could not plan reminders:", error)),
      WAIT_MS,
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [children, custodyChangedAt, hasCustody, kidOf, language, mayHaveCustody, queryClient, t, userId]);

  // The tabs go away when you sign out, and so does what was yours.
  useEffect(() => {
    if (!userId) return;
    return () => void syncReminders("packing", []);
  }, [userId]);
}
