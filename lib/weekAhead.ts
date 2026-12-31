import { parseBirthDate } from "./dateUtils";

/** The Monday of the week to look at: on Sunday the next one, on Monday this one. */
export const weekToPlan = (now: Date): Date | null => {
  const ahead = now.getDay() === 0 ? 1 : now.getDay() === 1 ? 0 : null;
  return ahead === null
    ? null
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
};

export type Run = { label: string; from: number; to: number };

/** Days in a row that say the same, as one. Days without anything are left out. */
export const runsOf = (labels: readonly (string | null)[]): Run[] => {
  const runs: Run[] = [];
  labels.forEach((label, day) => {
    if (label === null) return;
    const last = runs[runs.length - 1];
    if (last?.label === label && last.to === day - 1) last.to = day;
    else runs.push({ label, from: day, to: day });
  });
  return runs;
};

/** Today and tomorrow are on Home already. */
export const COUNT_FROM_DAYS = 2;
export const COUNT_DAYS = 28;

const DAY_MS = 86400000;
const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

export const daysUntil = (from: Date, to: Date) => dayNumber(to) - dayNumber(from);

export const isSoon = (days: number) => days >= COUNT_FROM_DAYS && days <= COUNT_DAYS;

/** The next birthday that is soon, with everybody who has it that day. */
export const nextBirthday = (
  children: readonly { name: string; date_of_birth?: string | null }[],
  today: Date,
): { names: string[]; days: number } | null => {
  let next: { names: string[]; days: number } | null = null;
  for (const child of children) {
    const born = parseBirthDate(child.date_of_birth);
    if (!born) continue;
    for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
      const day = new Date(year, born.getMonth(), born.getDate());
      // The calendar has the 29th of February only when there is one.
      if (day.getMonth() !== born.getMonth()) continue;
      const days = daysUntil(today, day);
      if (!isSoon(days)) continue;
      if (!next || days < next.days) next = { names: [child.name.trim()], days };
      else if (days === next.days) next.names.push(child.name.trim());
    }
  }
  return next;
};
