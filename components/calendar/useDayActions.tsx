import type { AgendaEvent } from "@/components/calendar/DayAgenda";
import { useChildren } from "@/hooks/queries/useChildren";
import { askAboutWaitingRow } from "@/hooks/queries/useOutbox";
import { useOpenPhoneEvent } from "@/hooks/queries/usePhoneCalendar";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { useLanguage } from "@/lib/i18n";
import React, { useState } from "react";
import { Alert } from "react-native";
import { ChildCalendarSheets } from "./ChildCalendarSheets";

/**
 * Opens what the app's own forms cannot change: something not sent yet, or an
 * event from the phone's calendar. False when the event is an ordinary one.
 */
export function useOpenOutsideEvent() {
  const { t } = useLanguage();
  const openPhoneEvent = useOpenPhoneEvent();
  return (event: AgendaEvent): boolean => {
    if (event.isWaiting) {
      askAboutWaitingRow(event.source.recurringActivityId ?? event.id, event.title);
      return true;
    }
    // It is not ours to change, so the phone's calendar shows it.
    if (event.source.phone_event_id) {
      openPhoneEvent(event.source.phone_event_id, event.source.start_time).catch(() =>
        Alert.alert(t("phoneCalendar.failed"), t("common.tryAgain")),
      );
      return true;
    }
    return false;
  };
}

/** Changing a day outside the calendar, with the calendar's own forms. */
export function useDayActions(userId: string | undefined) {
  const { data: children = [] } = useChildren(userId);
  const openOutside = useOpenOutsideEvent();
  const [action, setAction] = useState<{ key: number; date: Date; event?: AgendaEvent } | null>(
    null,
  );
  const open = (date: Date, event?: AgendaEvent) =>
    setAction((previous) => ({ key: (previous?.key ?? 0) + 1, date, event }));

  const event = action?.event;
  const personal = event?.childId === PERSONAL_ID;
  return {
    /** Add an event, change who is responsible, or add a to-do. */
    changeDay: (date: Date) => open(date),
    openEvent: (date: Date, picked: AgendaEvent) => {
      if (!openOutside(picked)) open(date, picked);
    },
    sheets: action ? (
      <ChildCalendarSheets
        key={action.key}
        child={
          event
            ? personal
              ? null
              : { id: event.childId, name: event.childName }
            : children.length === 1
              ? children[0]
              : null
        }
        childOptions={children}
        initialDate={action.date}
        personal={personal}
        offerPersonal
        mode={event ? "event" : "add"}
        event={event?.source}
      />
    ) : null,
  };
}
