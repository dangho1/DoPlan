import { getLocale, translate } from "./i18n";

/**
 * Birth-date helpers that tolerate bad stored values.
 *
 * Some rows in the existing database contain an empty/invalid date (for
 * example "0000-00-00"). `new Date("0000-00-00")` produces NaN, which used to
 * surface as "NaN years old" throughout the app.
 */

/**
 * React Query persists its cache to AsyncStorage as JSON, which turns `Date`
 * values into ISO strings. After a cold start the cached rows therefore still
 * look like dates to TypeScript but are strings at runtime. Accept both.
 */
export function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * When something is on, in a few words. The weekday alone means the nearest
 * one, so what is a week away or more says its date.
 */
export function shortWhen(start: Date, now: Date = new Date()): string {
  const days = Math.round(
    (new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  );
  const day = start.toLocaleDateString(
    getLocale(),
    days >= 0 && days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" },
  );
  const time = start.toLocaleTimeString(getLocale(), { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
}

export function parseBirthDate(value?: string | null): Date | null {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1900 || year > new Date().getFullYear()) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;

  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

/** True when the stored value is a real, plausible birthday. */
export const isValidBirthDate = (value?: string | null): boolean =>
  parseBirthDate(value) !== null;

/** Completed years, or null when the stored birthday is missing/invalid. */
export function calculateAge(value?: string | null): number | null {
  const birth = parseBirthDate(value);
  if (!birth) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function formatBirthDate(value?: string | null): string | null {
  const birth = parseBirthDate(value);
  if (!birth) return null;
  return birth.toLocaleDateString(getLocale(), {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function ageLabel(value?: string | null): string {
  const age = calculateAge(value);
  if (age === null) return translate("age.notSet");
  if (age === 0) return translate("age.underOne");
  return age === 1
    ? translate("age.oneYear")
    : translate("age.years", { count: `${age}` });
}
