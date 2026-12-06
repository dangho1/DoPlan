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
