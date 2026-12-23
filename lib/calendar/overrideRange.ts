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

/** Moving the first day past the last one brings the last day along. */
export const setRangeFrom = (range: OverrideRange, from: string): OverrideRange => ({
  from,
  to: range.to < from ? from : range.to,
});

/** The last day can never be before the first. */
export const setRangeTo = (range: OverrideRange, to: string): OverrideRange => ({
  from: range.from,
  to: to < range.from ? range.from : to,
});

export const isInRange = (range: OverrideRange, date: string) => {
  const day = date.slice(0, 10);
  return day >= range.from && day <= range.to;
};
