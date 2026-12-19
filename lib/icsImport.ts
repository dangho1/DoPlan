/**
 * Minimal iCalendar (`.ics`) import (DOP-123).
 *
 * Supports the fields calendar exports actually use: SUMMARY, LOCATION,
 * DESCRIPTION, DTSTART/DTEND/DURATION and simple RRULEs (daily/weekly with
 * BYDAY and COUNT/UNTIL). Monthly/yearly rules and EXDATE are skipped rather
 * than importing something wrong.
 *
 * Google Calendar has no public API worth wiring up for v1; Google, Apple and
 * Outlook all export .ics, which this covers.
 */

export type ImportedEvent = {
  name: string;
  location: string | null;
  notes: string | null;
  start: Date;
  end: Date;
};

const HORIZON_DAYS = 120;
const MAX_OCCURRENCES = 200;

const unfold = (text: string): string[] => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const unfolded: string[] = [];

  for (const line of lines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else {
      unfolded.push(line);
    }
  }

  return unfolded;
};

const parseDateValue = (value: string): Date | null => {
  const trimmed = value.trim();

  // 20260101T090000Z
  let match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(trimmed);
  if (match) {
    const [, year, month, day, hour, minute, second] = match;
    return match[7]
      ? new Date(
          Date.UTC(
            Number(year),
            Number(month) - 1,
            Number(day),
            Number(hour),
            Number(minute),
            Number(second),
          ),
        )
      : new Date(
          Number(year),
          Number(month) - 1,
          Number(day),
          Number(hour),
          Number(minute),
          Number(second),
        );
  }

  // 20260101 (all-day)
  match = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (match) {
    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day), 0, 0, 0);
  }

  return null;
};

const WEEKDAYS: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

const expandRule = (
  start: Date,
  durationMs: number,
  rule: string,
): { start: Date; end: Date }[] | null => {
  const parts = new Map(
    rule
      .split(";")
      .map((part) => part.split("=") as [string, string]),
  );

  const frequency = parts.get("FREQ");
  if (frequency !== "DAILY" && frequency !== "WEEKLY") return null;

  const count = Number.parseInt(parts.get("COUNT") ?? "", 10);
  const untilRaw = parts.get("UNTIL");
  const until = untilRaw ? parseDateValue(untilRaw) : null;
  const byDay = parts
    .get("BYDAY")
    ?.split(",")
    .map((day) => WEEKDAYS[day.replace(/^[+-]?\d/, "").toUpperCase()])
    .filter((day): day is number => day !== undefined);

  const horizon = new Date(Date.now() + HORIZON_DAYS * 24 * 60 * 60 * 1000);
  const occurrences: { start: Date; end: Date }[] = [];

  const cursor = new Date(start);
  let produced = 0;
  let guard = 0;

  while (cursor <= horizon && guard < 1000) {
    guard += 1;

    const matchesDay =
      frequency === "DAILY" || !byDay || byDay.includes(cursor.getDay());

    if (matchesDay) {
      const end = new Date(cursor.getTime() + durationMs);
      if (!until || cursor <= until) {
        occurrences.push({ start: new Date(cursor), end });
        produced += 1;
      }
    }

    if (count && produced >= Math.min(count, MAX_OCCURRENCES)) break;
    if (occurrences.length >= MAX_OCCURRENCES) break;

    cursor.setDate(cursor.getDate() + 1);
  }

  return occurrences;
};

export function parseIcs(text: string, fallbackName = "Imported event"): ImportedEvent[] {
  const lines = unfold(text);
  const events: ImportedEvent[] = [];

  let current: Record<string, string> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (!current) continue;
      const start = current.DTSTART ? parseDateValue(current.DTSTART) : null;
      if (!start) {
        current = null;
        continue;
      }

      let end = current.DTEND ? parseDateValue(current.DTEND) : null;
      const durationMs = end
        ? Math.max(end.getTime() - start.getTime(), 15 * 60 * 1000)
        : 60 * 60 * 1000;

      // All-day events (no DTEND time) become the whole day.
      if (!end) end = new Date(start.getTime() + durationMs);

      const name = current.SUMMARY?.trim() || fallbackName;
      const location = current.LOCATION?.trim() || null;
      const notes = current.DESCRIPTION?.trim() || null;

      const expanded = current.RRULE
        ? expandRule(start, durationMs, current.RRULE)
        : null;

      if (expanded) {
        for (const occurrence of expanded) {
          events.push({ name, location, notes, ...occurrence });
        }
      } else {
        events.push({ name, location, notes, start, end });
      }

      current = null;
      continue;
    }

    if (!current) continue;

    const separator = line.indexOf(":");
    if (separator === -1) continue;

    const rawKey = line.slice(0, separator);
    const value = line.slice(separator + 1);
    const key = rawKey.split(";")[0].toUpperCase();
    current[key] = value;
  }

  return events;
}
