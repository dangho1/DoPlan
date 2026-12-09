import { formatLocalDateKey } from "./calendar/utils";
import { getLocale, translate } from "./i18n";

/**
 * Swedish public holidays (DOP-123).
 *
 * Computed rather than stored: the moving dates follow Easter, Midsummer and
 * All Saints. The calendar injects them as read-only all-day markers.
 */

export type PublicHoliday = {
  dateKey: string;
  name: string;
};

const easterSunday = (year: number): Date => {
  // Anonymous Gregorian algorithm.
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;

  return new Date(year, month - 1, day);
};

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** Saturday on or after `from` (used by Midsummer and All Saints). */
const saturdayOnOrAfter = (year: number, monthIndex: number, day: number) => {
  const date = new Date(year, monthIndex, day);
  const offset = (6 - date.getDay() + 7) % 7;
  return addDays(date, offset);
};

export function getHolidays(year: number): PublicHoliday[] {
  const easter = easterSunday(year);

  const entries: { date: Date; name: string }[] = [
    { date: new Date(year, 0, 1), name: translate("holiday.newYear") },
    { date: new Date(year, 0, 6), name: translate("holiday.epiphany") },
    { date: addDays(easter, -2), name: translate("holiday.goodFriday") },
    { date: easter, name: translate("holiday.easterSunday") },
    { date: addDays(easter, 1), name: translate("holiday.easterMonday") },
    { date: new Date(year, 4, 1), name: translate("holiday.mayDay") },
    { date: addDays(easter, 39), name: translate("holiday.ascension") },
    { date: addDays(easter, 49), name: translate("holiday.whitSunday") },
    { date: new Date(year, 5, 6), name: translate("holiday.nationalDay") },
    { date: saturdayOnOrAfter(year, 5, 20), name: translate("holiday.midsummer") },
    { date: saturdayOnOrAfter(year, 9, 31), name: translate("holiday.allSaints") },
    { date: new Date(year, 11, 25), name: translate("holiday.christmas") },
    { date: new Date(year, 11, 26), name: translate("holiday.boxingDay") },
  ];

  return entries.map((entry) => ({
    dateKey: formatLocalDateKey(entry.date),
    name: entry.name,
  }));
}

const cache = new Map<string, Map<string, string>>();

export function getHolidayForDate(date: Date): string | null {
  const year = date.getFullYear();
  // Include the locale so switching language rebuilds the names.
  const cacheKey = `${year}:${getLocale()}`;
  let yearMap = cache.get(cacheKey);
  if (!yearMap) {
    yearMap = new Map(getHolidays(year).map((holiday) => [holiday.dateKey, holiday.name]));
    cache.set(cacheKey, yearMap);
  }

  return yearMap.get(formatLocalDateKey(date)) ?? null;
}
