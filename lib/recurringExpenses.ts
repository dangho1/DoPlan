import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";

export const INTERVAL_UNITS = ["day", "week", "month", "year"] as const;
export type IntervalUnit = (typeof INTERVAL_UNITS)[number];
export type Interval = { unit: IntervalUnit; count: number };

/** The ones to choose from, one tap each. */
export const COMMON_INTERVALS: readonly Interval[] = [
  { unit: "week", count: 1 },
  { unit: "week", count: 2 },
  { unit: "month", count: 1 },
  { unit: "month", count: 3 },
  { unit: "year", count: 1 },
];

export const sameInterval = (a: Interval, b: Interval) => a.unit === b.unit && a.count === b.count;

type Template = {
  start_date: string;
  day_of_month: number;
  interval_unit?: string | null;
  interval_count?: number | null;
};

/** Once a month until the database knows of anything else. */
export const getInterval = (template: Template): Interval => ({
  unit: INTERVAL_UNITS.find((unit) => unit === template.interval_unit) ?? "month",
  count: template.interval_count ?? 1,
});

/** The nth time after the first. The 31st is the last day in shorter months. */
function addIntervals(start: Date, { unit, count }: Interval, times: number): Date {
  const steps = count * times;
  if (unit === "day" || unit === "week") {
    return new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + steps * (unit === "week" ? 7 : 1),
    );
  }
  const month = start.getMonth() + steps * (unit === "year" ? 12 : 1);
  const lastDay = new Date(start.getFullYear(), month + 1, 0).getDate();
  return new Date(start.getFullYear(), month, Math.min(start.getDate(), lastDay));
}

/** The first time it is due after today, as YYYY-MM-DD. */
export function getNextDue(template: Template, today: string): string | null {
  const saved = parseLocalDateInput(template.start_date);
  if (!saved) return null;
  const interval = getInterval(template);
  // Saved by an older version: the day of the month is what counts.
  const start =
    interval.unit === "month" &&
    interval.count === 1 &&
    template.day_of_month !== Math.min(saved.getDate(), 28)
      ? new Date(saved.getFullYear(), saved.getMonth(), template.day_of_month)
      : saved;
  for (let times = 0; times < 50000; times += 1) {
    const due = formatLocalDateKey(addIntervals(start, interval, times));
    if (due > today) return due;
  }
  return null;
}
