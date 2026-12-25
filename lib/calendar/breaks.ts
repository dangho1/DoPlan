/** Days off, such as a school holiday. An event of its own kind, over whole days. */
export const BREAK_TYPE = "school_break";

export const isBreak = (event: { event_type?: string | null }) => event.event_type === BREAK_TYPE;

/** Whether somebody shown is off that day, which gives it a red number. */
export const isDayOff = (events: readonly { isBreak?: boolean; isDeclined?: boolean }[]) =>
  events.some((event) => !!event.isBreak && !event.isDeclined);
