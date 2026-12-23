import { parseLocalDateInput } from "./utils";

/** First and last day of a temporary change, both YYYY-MM-DD and included. */
export type OverrideRange = { from: string; to: string };

const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

/** How many days the change covers; 0 when a date is missing or they are swapped. */
export function countRangeDays(range: OverrideRange): number {
  const from = parseLocalDateInput(range.from);
  const to = parseLocalDateInput(range.to);
  if (!from || !to) return 0;
  return Math.max(0, dayNumber(to) - dayNumber(from) + 1);
}

/** The days from one to the other, whichever was picked first. */
export const rangeBetween = (a: string, b: string): OverrideRange =>
  a <= b ? { from: a, to: b } : { from: b, to: a };

export const isInRange = (range: OverrideRange, date: string) => {
  const day = date.slice(0, 10);
  return day >= range.from && day <= range.to;
};

/** The day of the month under a finger on a Monday-first month grid, kept inside the month. */
export function dayAtPoint(
  point: { x: number; y: number },
  grid: { width: number; rowHeight: number; leading: number; dayCount: number },
): number {
  const column = Math.min(6, Math.max(0, Math.floor((point.x / grid.width) * 7)));
  const row = Math.max(0, Math.floor(point.y / grid.rowHeight));
  return Math.min(grid.dayCount, Math.max(1, row * 7 + column - grid.leading + 1));
}

/** Every day of the range; long ones are cut at a year. */
export function getRangeDates(range: OverrideRange): Date[] {
  const from = parseLocalDateInput(range.from);
  if (!from) return [];
  return Array.from(
    { length: Math.min(366, countRangeDays(range)) },
    (_, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + index),
  );
}
