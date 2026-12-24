import type { CustodyOverride, CustodyOverrideRequest } from "./types";
import { parseMinutes } from "./utils";

const MINUTES_PER_DAY = 24 * 60;

/**
 * A day change needs another guardian's approval as soon as the child has
 * more than one guardian. A single guardian has nobody to ask, so their
 * change applies immediately (DOP-139).
 */
export const needsOverrideApproval = (guardianCount: number) =>
  guardianCount > 1;

export interface OverrideSpan {
  startMinutes: number;
  endMinutes: number;
}

/**
 * The minutes of the day an override covers. No (or an invalid/empty) time
 * window means the whole day; a window that crosses midnight is split in two.
 */
export const getOverrideSpans = (
  override: Pick<CustodyOverride, "start_time" | "end_time">,
): OverrideSpan[] => {
  const wholeDay = [{ startMinutes: 0, endMinutes: MINUTES_PER_DAY }];
  if (!override.start_time || !override.end_time) return wholeDay;

  const start = parseMinutes(override.start_time.slice(0, 5));
  const end = parseMinutes(override.end_time.slice(0, 5));
  if (start === null || end === null || start === end) return wholeDay;
  if (end > start) return [{ startMinutes: start, endMinutes: end }];

  return [
    { startMinutes: 0, endMinutes: end },
    { startMinutes: start, endMinutes: MINUTES_PER_DAY },
  ];
};

export type OverrideAssignee =
  | { kind: "parent"; userId: string; name: string }
  | { kind: "other"; name: string }
  | { kind: "none" };

/** Who the override (or request) hands the child to. */
export const getOverrideAssignee = (
  override: Pick<CustodyOverride, "assigned_user_id" | "assigned_label">,
  nameOf: (userId: string) => string | undefined,
): OverrideAssignee => {
  if (override.assigned_user_id) {
    return {
      kind: "parent",
      userId: override.assigned_user_id,
      name: nameOf(override.assigned_user_id) ?? "Guardian",
    };
  }
  const label = override.assigned_label?.trim();
  if (label) return { kind: "other", name: label };
  return { kind: "none" };
};

/** Pending requests that the signed-in guardian is expected to decide. */
export const requestsAwaitingMe = (
  requests: readonly CustodyOverrideRequest[],
  userId: string | undefined,
) =>
  requests.filter(
    (request) =>
      request.status === "pending" &&
      !!userId &&
      request.requested_by !== userId,
  );

/** Pending requests the signed-in guardian sent and is waiting on. */
export const requestsSentByMe = (
  requests: readonly CustodyOverrideRequest[],
  userId: string | undefined,
) =>
  requests.filter(
    (request) =>
      request.status === "pending" && !!userId && request.requested_by === userId,
  );

/** An answer this soon followed by a request back is one and the same reply. */
const COUNTER_WINDOW_MS = 10 * 60 * 1000;

const sameDay = (a: CustodyOverrideRequest, b: CustodyOverrideRequest) =>
  a.child_id === b.child_id && a.date.slice(0, 10) === b.date.slice(0, 10);

/**
 * The declined request that this one suggests another time for. The database
 * has no link between them: a counter-proposal is sent by the person who just
 * declined, for the same child and day.
 */
export const getCounteredRequest = (
  request: CustodyOverrideRequest,
  all: readonly CustodyOverrideRequest[],
): CustodyOverrideRequest | undefined =>
  all
    .filter((other) => {
      if (other.status !== "rejected" || !sameDay(request, other)) return false;
      if (!request.requested_by || other.reviewed_by !== request.requested_by) return false;
      if (other.requested_by === request.requested_by) return false;
      const waited = Date.parse(request.created_at ?? "") - Date.parse(other.reviewed_at ?? "");
      return waited >= 0 && waited <= COUNTER_WINDOW_MS;
    })
    .sort((a, b) => Date.parse(b.reviewed_at ?? "") - Date.parse(a.reviewed_at ?? ""))[0];

/** Whether the sender can still take this request to somebody else. */
export const canAskSomeoneElse = (
  request: CustodyOverrideRequest,
  all: readonly CustodyOverrideRequest[],
  userId: string | undefined,
  today: string,
): boolean =>
  !!userId &&
  request.requested_by === userId &&
  request.status !== "approved" &&
  !request.is_removal &&
  // Asking to have the child yourself is not something others can take over.
  request.assigned_user_id !== userId &&
  request.date.slice(0, 10) >= today &&
  !all.some(
    (other) =>
      other.id !== request.id &&
      sameDay(request, other) &&
      Date.parse(other.created_at ?? "") > Date.parse(request.created_at ?? ""),
  );

export const ADULT_AGE = 18;

/**
 * Who a request can be passed on to: adults who share the child and have not
 * already been asked. Someone whose age is unknown is not ruled out.
 */
export const peopleToAsk = <T extends { userId: string; age?: number | null }>(
  guardians: readonly T[],
  alreadyAsked: readonly (string | null | undefined)[],
): T[] =>
  guardians.filter(
    (guardian) =>
      !alreadyAsked.includes(guardian.userId) &&
      (guardian.age === null || guardian.age === undefined || guardian.age >= ADULT_AGE),
  );

export interface OwnedSpan extends OverrideSpan {
  userId: string;
}

const subtractSpan = (span: OwnedSpan, cut: OverrideSpan): OwnedSpan[] => {
  const pieces: OwnedSpan[] = [];
  if (cut.startMinutes > span.startMinutes) {
    pieces.push({
      ...span,
      endMinutes: Math.min(span.endMinutes, cut.startMinutes),
    });
  }
  if (cut.endMinutes < span.endMinutes) {
    pieces.push({
      ...span,
      startMinutes: Math.max(span.startMinutes, cut.endMinutes),
    });
  }
  // `cut` does not overlap `span` at all: keep it whole instead of dropping it.
  if (cut.endMinutes <= span.startMinutes || cut.startMinutes >= span.endMinutes) {
    return [span];
  }
  return pieces.filter((piece) => piece.endMinutes > piece.startMinutes);
};

/**
 * One child's custody on one date after a one-off override: the override wins
 * inside its time window, the weekly schedule stays in force outside it (the
 * same rule the child's day view uses).
 */
export const applyOverrideToSpans = (
  schedule: readonly OwnedSpan[],
  overrideSpans: readonly OverrideSpan[],
  overrideUserId: string,
): OwnedSpan[] => {
  const clipped = overrideSpans.reduce<OwnedSpan[]>(
    (spans, cut) => spans.flatMap((span) => subtractSpan(span, cut)),
    [...schedule],
  );
  return [
    ...clipped,
    ...overrideSpans.map((span) => ({ ...span, userId: overrideUserId })),
  ];
};
