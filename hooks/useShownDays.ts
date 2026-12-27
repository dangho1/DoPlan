import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useWithWaiting } from "@/hooks/queries/useOutbox";
import { useWithPhoneEvents } from "@/hooks/queries/usePhoneCalendar";
import { useTodos } from "@/hooks/queries/useTodos";
import { useCalendarDays } from "@/hooks/useCalendarDays";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { useMemo, useRef } from "react";

interface ShownDaysOptions {
  userId: string | undefined;
  /** Only this child's calendar. */
  childId?: string;
  /** Any day in the month to read. */
  month: Date;
  /** The children picked at the top; none picked shows them all. */
  shownChildIds: readonly string[];
  /** Off for a week that only shows what is already loaded. */
  load?: boolean;
}

/** The days of one month, for the children picked at the top of the calendar. */
export function useShownDays({ userId, childId, month, shownChildIds, load }: ShownDaysOptions) {
  const calendar = useFamilyCalendar(userId, childId, month, load);
  // Who is in the family does not change with the month, so the page stays put
  // while the next one loads.
  const lastLoaded = useRef(EMPTY_CALENDAR);
  if (calendar.data) lastLoaded.current = calendar.data;
  const known = lastLoaded.current;
  const hasLoaded = known !== EMPTY_CALENDAR;
  const loaded = useMemo(
    () => calendar.data ?? { ...known, events: [], recurringActivities: [], exceptions: [], overrides: [] },
    [calendar.data, known],
  );
  const data = useWithPhoneEvents(useWithWaiting(loaded, childId), userId, month, !childId);
  const { children } = data;

  const shownChildren = children.filter((child) => shownChildIds.includes(child.id));
  // Your own activities belong to no child, so one child's calendar has none.
  const pickedPersonal = !childId && shownChildIds.includes(PERSONAL_ID);
  const showsAll = shownChildren.length === 0 && !pickedPersonal;
  const visibleChildren = showsAll ? children : shownChildren;
  const showsPersonal = !childId && (showsAll || pickedPersonal);
  const days = useCalendarDays(data, userId, visibleChildren, showsPersonal);

  const { todos } = useTodos(userId);
  const getTodosDueOn = (dateKey: string) =>
    todos.filter(
      (todo) =>
        todo.due_date === dateKey &&
        (todo.child_id === null
          ? showsPersonal
          : visibleChildren.some((child) => child.id === todo.child_id)),
    );

  /** Whether a child changes hands this day, with or without a time set. */
  const hasHandover = ({ custody, handovers }: ReturnType<typeof days.getCustodyText>) =>
    handovers.length > 0 || custody.some((line) => line.changed);

  return {
    ...days,
    calendar,
    /** Whether any month has been loaded, so that a new one does not empty the page. */
    hasLoaded,
    children,
    pickedPersonal,
    showsAll,
    visibleChildren,
    showsPersonal,
    getTodosDueOn,
    hasHandover,
  };
}

export type ShownDays = ReturnType<typeof useShownDays>;
