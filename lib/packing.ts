import {
  getCustodySlots,
  getHandoverRule,
  NO_ONE_ID,
  type CustodySlot,
} from "./calendar/custodyDay";
import type { HandoverRule } from "./calendar/handover";
import type { CustodyOverride } from "./calendar/types";
import { formatLocalDateKey } from "./calendar/utils";

/** The database takes no more than this (packing_list.sql). */
const MAX_ITEMS = 50;
const MAX_LENGTH = 2000;

/** One thing per line or between commas, each once. */
export const readPackingText = (text: string): string[] => {
  const seen = new Set<string>();
  let length = 0;
  return text.split(/[\n,]/).flatMap((line) => {
    const item = line.trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key) || seen.size >= MAX_ITEMS || length + item.length > MAX_LENGTH) {
      return [];
    }
    seen.add(key);
    length += item.length;
    return [item];
  });
};

export type Packer = { name: string; items: readonly string[] };

/** "gym clothes, book", or with names when the children bring different things. */
export const describePacking = (children: readonly Packer[]): string | null => {
  const packing = children.filter(({ items }) => items.length > 0);
  if (packing.length === 0) return null;
  const lists = packing.map(({ items }) => items.join(", "));
  return packing.length === children.length && lists.every((list) => list === lists[0])
    ? lists[0]
    : packing.map(({ name }, index) => `${name}: ${lists[index]}`).join(". ");
};

/** The evening before, when there is still time to wash something. */
export const PACKING_HOUR = 18;

export type PackingReminder = {
  /** The day of the handover. */
  day: string;
  at: Date;
  /** Null when no time is agreed. */
  minute: number | null;
  /** What is agreed instead of a time, when something is. */
  rule: HandoverRule | null;
  owners: string[];
  childIds: string[];
};

type Custody = {
  schedules: Parameters<typeof getCustodySlots>[2];
  overrides: readonly CustodyOverride[];
};

/** Every time somebody new takes over, and who had the child until then. */
const takeovers = (slots: readonly CustodySlot[], previous: readonly CustodySlot[]) =>
  slots.flatMap(({ start, owners }, index) => {
    const before = index > 0 ? slots[index - 1].owners : previous[previous.length - 1]?.owners;
    return before && owners.some((owner) => !before.includes(owner))
      ? [{ minute: start, before, owners }]
      : [];
  });

/**
 * When this phone brings up the packing: for whoever has the child before the
 * handover, and for the children themselves. Only for children with a list.
 */
export function planPackingReminders({
  children,
  userId,
  now,
  daysAhead,
  custodyOn,
}: {
  children: readonly { id: string; items: readonly string[]; isMe: boolean }[];
  userId: string;
  now: Date;
  daysAhead: number;
  /** Null when it is not known who has the children that day. */
  custodyOn: (day: Date) => Custody | null;
}): PackingReminder[] {
  const reminders = new Map<string, PackingReminder>();
  const dayFrom = (offset: number, hour = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour);

  for (let ahead = 1; ahead <= daysAhead; ahead++) {
    const date = dayFrom(ahead);
    const at = dayFrom(ahead - 1, PACKING_HOUR);
    const custody = custodyOn(date);
    if (!custody || at <= now) continue;
    const { schedules, overrides } = custody;

    for (const child of children) {
      if (child.items.length === 0) continue;
      const slots = getCustodySlots(child.id, date, schedules, overrides);
      const previous = getCustodySlots(child.id, dayFrom(ahead - 1), schedules, overrides);
      for (const { minute, before, owners } of takeovers(slots, previous)) {
        const leavesMe = before.includes(userId) && !owners.includes(userId);
        if ((!leavesMe && !child.isMe) || owners.includes(NO_ONE_ID)) continue;
        const agreed = getHandoverRule(child.id, date, schedules, overrides);
        const reminder: PackingReminder = {
          day: formatLocalDateKey(date),
          at,
          minute: minute > 0 ? minute : null,
          rule: minute === 0 && agreed?.kind !== "custom" ? agreed : null,
          owners,
          childIds: [child.id],
        };
        const { childIds: _ids, ...same } = reminder;
        const key = JSON.stringify(same);
        const together = reminders.get(key);
        if (together) together.childIds.push(child.id);
        else reminders.set(key, reminder);
      }
    }
  }
  return [...reminders.values()];
}
