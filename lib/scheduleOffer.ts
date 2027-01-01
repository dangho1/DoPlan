import { isEmptyCustodyPlan } from "./calendar/custodyPlan";
import { householdProposalOf } from "./householdProposal";
import { scheduleDrafts } from "./copyChild";

type Guardian = { userId: string; name: string; isKid?: boolean; withoutSchedule: boolean };
type Schedules = Parameters<typeof scheduleDrafts>[0];

/** The children whose schedule this account has said no to seeing. */
export const readDeclined = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];

const otherAdults = <T extends Guardian>(guardians: readonly T[] | undefined, userId: string): T[] => {
  const adults = (guardians ?? []).filter(({ isKid }) => !isKid);
  // A child who shares the family calendar does not decide on it.
  return adults.some((adult) => adult.userId === userId)
    ? adults.filter((adult) => adult.userId !== userId)
    : [];
};

/**
 * Another parent uses a custody schedule for children this account shares with
 * them, but has said it does not need one. One parent at a time.
 */
export function getScheduleOffer<T extends Guardian>({
  userId,
  children,
  guardians,
  schedules,
  proposals,
  declined,
}: {
  userId: string;
  children: readonly { id: string; name: string }[];
  guardians: Record<string, T[]>;
  schedules: readonly (Schedules[number] & { child_id: string })[];
  proposals: readonly {
    child_id: string;
    requested_by: string | null;
    proposed_schedules: unknown;
  }[];
  declined: readonly string[];
}): { other: T; children: { id: string; name: string }[] } | null {
  let offer: { other: T; children: { id: string; name: string }[] } | null = null;
  for (const child of children) {
    if (declined.includes(child.id)) continue;
    const waiting = proposals.filter((item) => item.child_id === child.id);
    // Mine is with them, or they ask about how the children live: that is
    // answered on its own.
    if (waiting.some((item) => item.requested_by === userId || householdProposalOf(item))) continue;
    const other = otherAdults(guardians[child.id], userId).find(
      (adult) =>
        // They do not use it any more either.
        !adult.withoutSchedule &&
        (waiting.some((item) => item.requested_by === adult.userId) ||
        !isEmptyCustodyPlan(
          scheduleDrafts(
            schedules.filter((row) => row.child_id === child.id && row.user_id === adult.userId),
            [adult.userId],
          ),
        )),
    );
    if (!other || (offer && offer.other.userId !== other.userId)) continue;
    offer ??= { other, children: [] };
    offer.children.push({ id: child.id, name: child.name.trim() });
  }
  return offer;
}

/** Those who share the child, when none of them wants the schedule. Otherwise nobody. */
export function withoutSchedule<T extends Guardian>(
  guardians: readonly T[] | undefined,
  userId: string,
): T[] {
  const others = otherAdults(guardians, userId);
  return others.every((other) => other.withoutSchedule) ? others : [];
}
