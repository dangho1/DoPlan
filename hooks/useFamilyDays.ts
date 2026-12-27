import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useWithWaiting } from "@/hooks/queries/useOutbox";
import { useWithPhoneEvents } from "@/hooks/queries/usePhoneCalendar";
import { useCalendarDays } from "@/hooks/useCalendarDays";

/** The whole family's days in the month of `date`, as the calendar shows them. */
export function useFamilyDays(userId: string | undefined, date: Date) {
  const { data: loaded } = useFamilyCalendar(userId, undefined, date);
  const family = loaded ?? EMPTY_CALENDAR;
  const data = useWithPhoneEvents(useWithWaiting(family), userId, date);
  return {
    hasLoaded: !!loaded,
    children: data.children,
    ...useCalendarDays(data, userId, data.children, true),
  };
}
