import {
  getDraftsRolling,
  isEmptyCustodyPlan,
  planToDrafts,
  readSimplePlan,
  type CustodyDrafts,
} from "./calendar/custodyPlan";
import type { FamilyChild } from "./familySchedule";
import { usesCustody, type Household } from "./household";

/**
 * Whoever changes to "we live together" or "I have the children on my own" asks
 * the other parent with a proposal like any other: no custody days at all, or
 * every day with the one who asks. So it is answered, told and saved the same way.
 */
export type HouseholdProposal = Extract<Household, "together" | "alone">;

export const asksWith = (household: Household | null): household is HouseholdProposal =>
  household === "together" || household === "alone";

export function readHouseholdProposal(
  drafts: CustodyDrafts,
  requestedBy: string | null,
): HouseholdProposal | null {
  if (Object.keys(drafts).length === 0) return null;
  if (isEmptyCustodyPlan(drafts)) return "together";
  const plan = getDraftsRolling(drafts) ? null : readSimplePlan(drafts);
  return plan?.kind === "weekdays" && plan.owners.every((owner) => owner === requestedBy)
    ? "alone"
    : null;
}

/**
 * What this account has said about how the children live, when a yes to the
 * schedule would change it. Null when they go together, or it is about just that.
 */
export const clashingHousehold = (
  household: Household | null,
  drafts: CustodyDrafts,
  requestedBy: string | null,
): HouseholdProposal | null =>
  asksWith(household) && !readHouseholdProposal(drafts, requestedBy) ? household : null;

/** The same about a row as it is saved. */
export const householdProposalOf = (proposal: {
  proposed_schedules: unknown;
  requested_by: string | null;
}) =>
  readHouseholdProposal((proposal.proposed_schedules ?? {}) as CustodyDrafts, proposal.requested_by);

/**
 * What there is to ask, for each child. Not for a child nobody shares, one that
 * has been asked about or is so already, or one the other parent asks the same
 * kind of question about, as that is answered first. Custody days that they have
 * proposed are answered by this, so those children are in it too.
 */
export function householdDrafts<
  T extends FamilyChild & { isTheirs: boolean; asksHousehold: boolean },
>(
  household: Household,
  children: readonly T[],
  userId: string,
  /** The other parent is told about a change also when there are no days to remove. */
  isChange = false,
): { child: T; drafts: CustodyDrafts }[] {
  if (!asksWith(household)) return [];
  const owner = household === "alone" ? userId : null;
  return children.flatMap((child) => {
    if (child.adults.length < 2 || child.asksHousehold) return [];
    const now = child.pending ?? child.saved;
    const isNews = isChange && household === "together" && !child.pending;
    if (!child.isTheirs && !isNews && readHouseholdProposal(now, userId) === household) return [];
    const owners = Array.from({ length: 7 }, () => owner);
    return [{ child, drafts: planToDrafts({ kind: "weekdays", owners }, child.adults) }];
  });
}

/**
 * The children whose days come next after changing to living apart. One nobody
 * shares may have another parent, so it is not part of what these two agree on.
 */
export const childrenToFill = <T extends FamilyChild & { isMissing: boolean }>(
  children: readonly T[],
  userId: string,
): T[] => {
  const shared = children.filter((child) => child.adults.length > 1);
  return (shared.length > 0 ? shared : [...children]).map((child) =>
    // What I asked about the last choice is withdrawn with it.
    child.pending && readHouseholdProposal(child.pending, userId)
      ? { ...child, pending: null, isMissing: isEmptyCustodyPlan(child.saved) }
      : child,
  );
};

/** When a child got its second parent in the app. */
export function sharedSince(adults: readonly { since: string | null }[]): number | null {
  const times = adults.map(({ since }) => (since ? Date.parse(since) : 0)).sort((a, b) => a - b);
  return times[1] ?? null;
}

const SAME_TIME = 60 * 1000;

/**
 * The children the two were connected by, and those shared later. The first are
 * what "we live together" and a common schedule are about. The later ones may live otherwise, such as
 * every other week with somebody else, so they are only added when chosen.
 */
export function splitShared<T extends { child: { sharedAt: number | null } }>(
  items: readonly T[],
): { first: T[]; later: T[] } {
  const start = Math.min(...items.flatMap(({ child }) => child.sharedAt ?? []));
  // One nobody shares comes after those that are, and alone it is all there is.
  const isFirst = ({ child }: T) =>
    start === Infinity || (child.sharedAt !== null && child.sharedAt - start <= SAME_TIME);
  return { first: items.filter(isFirst), later: items.filter((item) => !isFirst(item)) };
}

/**
 * The children who live otherwise than the two who live together say: shared
 * later, or only mine. They keep their custody days until they are added.
 */
export const livingOtherwise = (
  children: readonly { id: string }[],
  guardians: Readonly<Record<string, readonly { since: string | null; isKid?: boolean }[]>>,
): string[] =>
  splitShared(
    children.map(({ id }) => ({
      child: {
        id,
        sharedAt: sharedSince((guardians[id] ?? []).filter(({ isKid }) => !isKid)),
      },
    })),
  ).later.map(({ child }) => child.id);

/**
 * Invites from whoever also says that we live together belong to that question.
 * The rest, and those for a child's own account, are asked about on their own.
 */
export function invitesWithTalks<I extends { invited_by?: string; asKid?: boolean }>(
  talks: readonly {
    key: string;
    other: { userId: string };
    proposal: CustodyDrafts;
    requestIds: readonly string[];
  }[],
  invites: readonly I[],
): { joined: Record<string, I[]>; alone: I[] } {
  const joined: Record<string, I[]> = {};
  const alone: I[] = [];
  for (const invite of invites) {
    const talk = invite.asKid
      ? undefined
      : talks.find(
          ({ other, proposal, requestIds }) =>
            other.userId === invite.invited_by &&
            requestIds.length > 0 &&
            readHouseholdProposal(proposal, other.userId) === "together",
        );
    if (talk) (joined[talk.key] ??= []).push(invite);
    else alone.push(invite);
  }
  return { joined, alone };
}

/** The one I share children with, or null when that is nobody or more than one. */
export const onlyOther = (
  children: readonly Pick<FamilyChild, "adults">[],
  userId: string,
): string | null => {
  const others = new Set(children.flatMap((child) => child.adults.filter((id) => id !== userId)));
  return others.size === 1 ? [...others][0] : null;
};

/** The children this account has been asked about sharing. */
export const readShareAsked = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];

/**
 * The children only I have, which can be shared with whoever I say I live with.
 * Not one that they have an invite for already.
 */
export const childrenToShare = <T extends Pick<FamilyChild, "id" | "adults">>(
  children: readonly T[],
  otherId: string,
  invites: readonly { child_id: string; invited_user_id: string }[],
): T[] =>
  children.filter(
    (child) =>
      child.adults.length < 2 &&
      !invites.some((invite) => invite.child_id === child.id && invite.invited_user_id === otherId),
  );

/**
 * Whether a yes to "we live together" is the whole answer for this account, or
 * whether it shares other children with somebody else. Those shared with whoever
 * asks can keep their days, as they are shown for them alone.
 */
export const isAboutAll = (
  shared: readonly { id: string; adults: readonly string[] }[],
  asked: readonly { id: string }[],
  requestedBy: string | null = null,
) =>
  shared.every(
    (child) =>
      child.adults.length < 2 ||
      asked.some(({ id }) => id === child.id) ||
      (child.adults.length === 2 && !!requestedBy && child.adults.includes(requestedBy)),
  );

/**
 * What a yes to a schedule changes in how the children live for whoever says
 * it, or null when that stays. With days to share they live apart, also when
 * this account said something else before, unless it is only about children who
 * live otherwise than the rest.
 */
export function householdAfterYes(
  current: Household | null,
  proposal: { drafts: CustodyDrafts; requestedBy: string | null },
  shared: readonly { id: string; adults: readonly string[] }[],
  asked: readonly { id: string }[],
  otherwise: readonly string[] = [],
): Household | null {
  const isAside = current === "together" && asked.every(({ id }) => otherwise.includes(id));
  const next =
    readHouseholdProposal(proposal.drafts, proposal.requestedBy) !== "together"
      ? usesCustody(current) || isAside ? current : "apart"
      : isAboutAll(shared, asked, proposal.requestedBy) ? "together" : current;
  return next === current ? null : next;
}
