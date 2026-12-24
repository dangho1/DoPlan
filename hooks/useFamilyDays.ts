import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useWithWaiting } from "@/hooks/queries/useOutbox";
import { useWithPhoneEvents } from "@/hooks/queries/usePhoneCalendar";
import { useCalendarDays } from "@/hooks/useCalendarDays";

/** The whole family's days in the month of `date`, as the calendar shows them. */
export function useFamilyDays(userId: string | undefined, date: Date) {
  const family = useFamilyCalendar(userId, undefined, date).data ?? EMPTY_CALENDAR;
  const data = useWithPhoneEvents(useWithWaiting(family), userId, date);
  return { children: data.children, ...useCalendarDays(data, userId, data.children, true) };
}
