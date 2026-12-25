import type { AgendaEvent } from "@/components/calendar/DayAgenda";
import { useChildren } from "@/hooks/queries/useChildren";
import { askAboutWaitingRow } from "@/hooks/queries/useOutbox";
import { useOpenPhoneEvent } from "@/hooks/queries/usePhoneCalendar";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { useLanguage } from "@/lib/i18n";
import React, { useState } from "react";
import { Alert } from "react-native";
import { DaySheet } from "../DaySheet";
import type { AddFormKind } from "./AddChoices";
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
      askAboutWaitingRow(
        event.people.map(({ rowId }) => rowId),
        event.title,
      );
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

type Action = {
  key: number;
  date: Date;
  mode: "add" | "override" | "event";
  form?: AddFormKind;
  child: { id: string; name: string } | null;
  event?: AgendaEvent;
};

/** Changing a day outside the calendar, with the calendar's own forms. */
export function useDayActions(userId: string | undefined) {
  const { data: children = [] } = useChildren(userId);
  const openOutside = useOpenOutsideEvent();
  const [day, setDay] = useState<{ date: Date; visible: boolean } | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const open = (next: Omit<Action, "key">) =>
    setAction((previous) => ({ ...next, key: (previous?.key ?? 0) + 1 }));

  const openEvent = (date: Date, event: AgendaEvent) => {
    if (openOutside(event)) return;
    const child =
      event.childId === PERSONAL_ID ? null : { id: event.childId, name: event.childName };
    open({ date, mode: "event", child, event });
  };

  const closeDay = () => {
    setAction(null);
    setDay((current) => current && { ...current, visible: false });
  };

  const forms = action ? (
    <ChildCalendarSheets
      key={action.key}
      child={action.child}
      childOptions={children}
      initialDate={action.date}
      personal={action.event?.childId === PERSONAL_ID}
      offerPersonal
      mode={action.mode}
      initialForm={action.form}
      event={action.event?.source}
      onLeave={closeDay}
    />
  ) : null;

  return {
    /** Shows the day with everything on it, to change or add to. */
    openDay: (date: Date) => {
      setAction(null);
      setDay({ date, visible: true });
    },
    openEvent,
    /** Straight to one of the forms, for today until another day is picked in it. */
    add: (form: AddFormKind) => {
      setDay(null);
      open({
        date: new Date(),
        mode: "add",
        form,
        child: children.length === 1 ? children[0] : null,
      });
    },
    sheets: (
      <>
        {day ? (
          <DaySheet
            date={day.date}
            userId={userId}
            visible={day.visible}
            onClose={closeDay}
            onOpenEvent={(event) => openEvent(day.date, event)}
            onChangeCustody={(child) => open({ date: day.date, mode: "override", child })}
            onAdd={(form) =>
              open({
                date: day.date,
                mode: "add",
                form,
                child: children.length === 1 ? children[0] : null,
              })
            }
          >
            {day.visible ? forms : null}
          </DaySheet>
        ) : null}
        {day?.visible ? null : forms}
      </>
    ),
  };
}
