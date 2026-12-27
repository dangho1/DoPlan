import { groupSentTogether } from "@/lib/sentTogether";
import { PERSONAL_ID } from "./personal";

/** Someone an event is for, with the row that is theirs. */
export type EventPerson = { rowId: string; childId: string; name: string; color: string };

type ShownEvent = {
  childId: string;
  childName: string;
  title: string;
  startLabel: string;
  endLabel: string;
  daysLabel?: string;
  location?: string | null;
  isRecurring: boolean;
  isPending: boolean;
  isDeclined?: boolean;
  isCancelled?: boolean;
  isLapsed?: boolean;
  isWaiting?: boolean;
  /** When it was added: the same for all rows added in one go. */
  sentAt?: string | null;
  people: EventPerson[];
  source: { notes?: string };
};

/**
 * One event added for several people is a row for each, shown as one. Whoever
 * has had theirs changed since, or declined, gets a line of their own.
 */
export function eventsTogether<T extends ShownEvent>(events: readonly T[]): T[] {
  return groupSentTogether(events, (event) =>
    event.sentAt
      ? JSON.stringify([
          event.sentAt,
          event.title,
          event.startLabel,
          event.endLabel,
          event.daysLabel ?? "",
          event.location?.trim() ?? "",
          event.source.notes?.trim() ?? "",
          event.isRecurring,
          !!event.isDeclined,
          !!event.isCancelled,
          !!event.isWaiting,
          !!event.isLapsed,
        ])
      : null,
  ).flatMap((together) => {
    // An imported file is saved in one go too, and may hold the same thing twice.
    if (new Set(together.map(({ childId }) => childId)).size < together.length) return together;
    const forChildren = together.filter(({ childId }) => childId !== PERSONAL_ID);
    // The one that waits for an answer is the one to open.
    const shown = forChildren.find(({ isPending }) => isPending) ?? forChildren[0] ?? together[0];
    const people = together.flatMap((event) => event.people);
    return [
      {
        ...shown,
        people,
        childName: people.map(({ name }) => name).join(", "),
        isPending: together.some(({ isPending }) => isPending),
      },
    ];
  });
}
