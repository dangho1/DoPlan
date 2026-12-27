/**
 * The calendar's months are one long list of weeks, so they scroll into each
 * other. A week is known by its place in that list.
 */
const DAY_MS = 86400000;
const FIRST_MONDAY = { year: 2000, monthIndex: 0, date: 3 };
const FIRST_DAY_NUMBER =
  Date.UTC(FIRST_MONDAY.year, FIRST_MONDAY.monthIndex, FIRST_MONDAY.date) / DAY_MS;

/** A hundred years, to the end of 2099. */
export const WEEK_COUNT = 5218;

const clampWeek = (week: number) => Math.min(WEEK_COUNT - 1, Math.max(0, week));

/** Counted in whole days, so summer time does not move a date to another week. */
export const weekOf = (date: Date): number =>
  clampWeek(
    Math.floor(
      (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS - FIRST_DAY_NUMBER) / 7,
    ),
  );

/** Monday is weekday 0. */
export const dayInWeek = (week: number, weekday: number): Date =>
  new Date(FIRST_MONDAY.year, FIRST_MONDAY.monthIndex, FIRST_MONDAY.date + week * 7 + weekday);

/** The month most of the week is in, as its first day. */
export const monthOfWeek = (week: number): Date => {
  const thursday = dayInWeek(week, 3);
  return new Date(thursday.getFullYear(), thursday.getMonth(), 1);
};

/** How many weeks a month needs to be seen whole. Five, except for a few that need six. */
export const weeksToShow = (month: Date): number => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  return Math.max(5, weekOf(last) - weekOf(first) + 1);
};

/** The day under a finger, when the list is scrolled this far. */
export const dayInStrip = (
  point: { x: number; y: number },
  strip: { width: number; rowHeight: number; offset: number; rows: number },
): Date => {
  const weekday = Math.min(6, Math.max(0, Math.floor((point.x / strip.width) * 7)));
  // A finger outside the list stays on the nearest week in sight.
  const y = Math.min(strip.rows * strip.rowHeight - 1, Math.max(0, point.y));
  return dayInWeek(clampWeek(Math.floor((y + strip.offset) / strip.rowHeight)), weekday);
};
