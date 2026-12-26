/** Where other calendars read DoPlan, see supabase/functions/calendar-feed. */
export const calendarLink = (supabaseUrl: string, token: string) =>
  `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/calendar-feed/${token}.ics`;

/** The same link in the form that makes a phone offer to subscribe to it. */
export const subscribeLink = (link: string) => link.replace(/^https?:/, "webcal:");

/** DoPlan's own days, come back by way of Google or Apple's calendar. */
export const isOwnFeed = (calendar: { title?: string | null }) =>
  calendar.title?.trim() === "DoPlan";
