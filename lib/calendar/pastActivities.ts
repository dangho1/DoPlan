import { formatLocalDateKey, formatLocalTimeOfDay } from "./utils";

/** Something entered before, to fill the next one in from. */
export type PastActivity = {
  name: string;
  /** Null for one of your own. */
  childId: string | null;
  /** HH:MM, or null when it went on over several days. */
  start: string | null;
  end: string | null;
  location: string | null;
  /** When it was, to put the latest first. */
  at: string;
  /** Repeats already. */
  isSeries?: boolean;
};

const SHOWN = 3;
const MIN_LETTERS = 2;

export const pastFromEvent = (event: {
  activity_name: string | null;
  child_id: string | null;
  start_time: string;
  end_time: string;
  location: string | null;
}): PastActivity => {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const sameDay = formatLocalDateKey(start) === formatLocalDateKey(end);
  return {
    name: event.activity_name?.trim() ?? "",
    childId: event.child_id,
    start: sameDay ? formatLocalTimeOfDay(start).slice(0, 5) : null,
    end: sameDay ? formatLocalTimeOfDay(end).slice(0, 5) : null,
    location: event.location?.trim() || null,
    at: event.start_time,
  };
};

const normal = (text: string) => text.trim().toLocaleLowerCase();

/**
 * Whether the same thing was on a week before, at the same time and for every
 * chosen child: then it is a series, and not something to enter every week. Not
 * when it repeats already, or has been entered for the week after too.
 */
export function wasWeekBefore(
  past: readonly PastActivity[],
  next: { name: string; /** Null for yourself. */ childIds: readonly (string | null)[]; date: Date; start: string },
): boolean {
  const name = normal(next.name);
  if (!name || next.childIds.length === 0) return false;
  const dayFrom = (days: number) =>
    formatLocalDateKey(
      new Date(next.date.getFullYear(), next.date.getMonth(), next.date.getDate() + days),
    );
  const [before, after] = [dayFrom(-7), dayFrom(7)];
  return next.childIds.every((childId) => {
    const same = past.filter(
      (item) => item.childId === childId && item.start === next.start && normal(item.name) === name,
    );
    const isOn = (day: string) =>
      same.some((item) => !item.isSeries && formatLocalDateKey(new Date(item.at)) === day);
    return !same.some(({ isSeries }) => isSeries) && isOn(before) && !isOn(after);
  });
}

/**
 * One suggestion per name that has a word beginning with what is written. A
 * chosen child's own comes before another child's, then the latest.
 */
export function suggestActivities(
  past: readonly PastActivity[],
  written: string,
  childIds: readonly string[],
): PastActivity[] {
  const query = normal(written);
  if (query.length < MIN_LETTERS) return [];
  const isChosen = (item: PastActivity) => item.childId !== null && childIds.includes(item.childId);
  const matches = past
    .filter(({ name }) => {
      const text = normal(name);
      return text.startsWith(query) || text.includes(` ${query}`);
    })
    .sort(
      (a, b) =>
        Number(isChosen(b)) - Number(isChosen(a)) || Date.parse(b.at) - Date.parse(a.at),
    );
  const byName = new Map<string, PastActivity>();
  for (const item of matches) {
    if (!byName.has(normal(item.name))) byName.set(normal(item.name), item);
  }
  return [...byName.values()].slice(0, SHOWN);
}
