import { getCustodySlots, NO_ONE_ID, OTHER_PREFIX } from "./calendar/custodyDay";
import { agreedFor, takeovers, type Custody, type UpcomingHandover } from "./packing";

/** The database takes no more than this (handover_notes.sql). */
export const MAX_ITEM = 40;
export const MAX_NOTE = 80;

/** What there is a button for. Saved as "#medicine", and read in each phone's own language. */
export const HANDOVER_CHOICES = ["medicine", "homework", "gym", "sleep", "ate", "cold"] as const;
export type HandoverChoice = (typeof HANDOVER_CHOICES)[number];

export type HandoverNote = {
  id: string;
  child_id: string;
  /** YYYY-MM-DD */
  day: string;
  from_user: string;
  to_users: string[];
  items: string[];
  note: string | null;
  sent_at: string;
  seen_by: string | null;
  seen_at: string | null;
};

export const toItem = (choice: HandoverChoice) => `#${choice}`;

/** The button an item is from, or null for somebody's own words. */
export const choiceOf = (item: string): HandoverChoice | null =>
  HANDOVER_CHOICES.find((choice) => toItem(choice) === item) ?? null;

/** Somebody's own words, which are never taken for one of the buttons. */
export const readOwnItem = (text: string) =>
  text.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, MAX_ITEM).trim();

/** Own words used this lately for the child stay as buttons. */
const REMEMBERED_NOTES = 10;

/** The own words somebody has written for a child before, the latest first. */
export function ownItemsBefore(
  notes: readonly HandoverNote[],
  childId: string,
  userId: string,
): string[] {
  const latest = notes
    .filter((note) => note.child_id === childId && note.from_user === userId)
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, REMEMBERED_NOTES);
  return [...new Set(latest.flatMap(({ items }) => items.filter((item) => !item.startsWith("#"))))];
}

export type HandingOver = Pick<UpcomingHandover, "minute" | "rule" | "childIds"> & {
  /** Who takes over, all of them in the app. */
  to: string[];
};

/**
 * The handovers of a day where `userId` leaves the children to somebody else in
 * the app, the ones that have been too. Children who go together come as one.
 */
export function listHandingOver({
  childIds,
  userId,
  date,
  custody,
  isInApp,
}: {
  childIds: readonly string[];
  userId: string;
  date: Date;
  custody: Custody;
  isInApp: (owner: string) => boolean;
}): HandingOver[] {
  const { schedules, overrides } = custody;
  const before = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  const found = new Map<string, HandingOver>();
  for (const childId of childIds) {
    for (const change of takeovers(
      getCustodySlots(childId, date, schedules, overrides),
      getCustodySlots(childId, before, schedules, overrides),
    )) {
      if (!change.before.includes(userId) || change.owners.includes(userId)) continue;
      const to = change.owners.filter(
        (owner) => owner !== NO_ONE_ID && !owner.startsWith(OTHER_PREFIX) && isInApp(owner),
      );
      if (to.length === 0) continue;
      const handover = {
        minute: change.minute > 0 ? change.minute : null,
        rule: agreedFor(childId, date, change.minute, custody),
        to,
      };
      const key = JSON.stringify(handover);
      const together = found.get(key);
      if (together) together.childIds.push(childId);
      else found.set(key, { ...handover, childIds: [childId] });
      // There is one note a day for each child.
      break;
    }
  }
  return [...found.values()].sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

/** What to show whoever has taken over: all of today's, and yesterday's until it is seen. */
export const listReceived = (
  notes: readonly HandoverNote[],
  userId: string,
  today: string,
  yesterday: string,
): HandoverNote[] =>
  notes
    .filter(
      (note) =>
        note.to_users.includes(userId) &&
        (note.day >= today || (note.day === yesterday && !note.seen_at)),
    )
    .sort((a, b) => a.sent_at.localeCompare(b.sent_at));
