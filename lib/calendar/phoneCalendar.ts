import { PERSONAL_ID } from "./personal";

/** What we use of an event in the phone's own calendar. */
export type PhoneEvent = {
  id: string;
  title?: string | null;
  startDate: string | Date;
  endDate: string | Date;
  allDay?: boolean;
  location?: string | null;
};

export type PhoneCalendarEvent = {
  id: string;
  child_id: string;
  user_id: null;
  approval_status: "approved";
  activity_name: string;
  start_time: string;
  end_time: string;
  location: string | null;
  notes: null;
  /** Its id in the phone's calendar, to open it there. */
  phone_event_id: string;
};

/** Android keeps whole days in UTC, ending at midnight after the last one. */
const utcDay = (date: Date, minutes = 0) =>
  new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, minutes);

/**
 * An event in the phone's calendar as one of your own activities. It only ever
 * exists on the phone: nothing here is saved or sent.
 */
export function fromPhoneEvent(
  event: PhoneEvent,
  untitled: string,
  allDayInUtc: boolean,
): PhoneCalendarEvent | null {
  let start = new Date(event.startDate);
  let end = new Date(event.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  if (event.allDay && allDayInUtc) {
    end = utcDay(end > start ? end : new Date(start.getTime() + 24 * 60 * 60 * 1000), -1);
    start = utcDay(start);
  }
  return {
    // A repeating event has the same id every time.
    id: `phone-${event.id}-${start.toISOString()}`,
    child_id: PERSONAL_ID,
    user_id: null,
    approval_status: "approved",
    activity_name: event.title?.trim() || untitled,
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    location: event.location?.trim() || null,
    notes: null,
    phone_event_id: event.id,
  };
}

/** Birthday and holiday calendars are left out until you ask for them. */
export const suggestedCalendarIds = (
  calendars: readonly { id: string; type?: string; allowsModifications: boolean }[],
) =>
  calendars
    .filter(
      (calendar) =>
        calendar.allowsModifications &&
        calendar.type !== "birthdays" &&
        calendar.type !== "subscribed",
    )
    .map((calendar) => calendar.id);
