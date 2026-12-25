import type { CustodyOverride, CustodyOverrideRequest } from "./types";
import { getRangeDates, type OverrideRange } from "./overrideRange";
import { formatLocalDateKey, parseMinutes } from "./utils";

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
  ].filter((span) => span.endMinutes > span.startMinutes);
};

export type RequestTimes = { start: string; end: string };
type DayTimes = Pick<CustodyOverrideRequest, "date" | "start_time" | "end_time">;

/**
 * One row per day, which is how changes are stored. The times are when the
 * first day starts and the last one ends; the days between are whole.
 */
export function splitOverDays(range: OverrideRange, times: RequestTimes | null): DayTimes[] {
  const dates = getRangeDates(range).map(formatLocalDateKey);
  const last = dates.length - 1;
  return dates.flatMap((date, index): DayTimes[] => {
    const start = times && index === 0 ? times.start : "00:00";
    const end = times && index === last ? times.end : "00:00";
    // Until midnight when the last day begins: nothing of that day is left.
    if (times && last > 0 && index === last && end === "00:00") return [];
    // The same time twice is read as the whole day.
    return [
      start === end
        ? { date, start_time: null, end_time: null }
        : { date, start_time: start, end_time: end },
    ];
  });
}

/** What was asked in one go: the same change for some children and days in a row. */
export type OverrideRequestGroup = {
  /** The first request's id. */
  id: string;
  requests: CustodyOverrideRequest[];
  childIds: string[];
  range: OverrideRange;
  /** From when on the first day until when on the last; null for whole days. */
  times: RequestTimes | null;
};

const nextDay = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return formatLocalDateKey(new Date(year, month - 1, day + 1));
};

/**
 * Puts together requests that were sent together. They are saved in one
 * statement, so the database gives them the very same `created_at`.
 */
export function groupOverrideRequests(
  requests: readonly CustodyOverrideRequest[],
): OverrideRequestGroup[] {
  const sentTogether = (request: CustodyOverrideRequest) =>
    request.created_at
      ? JSON.stringify([
          request.created_at,
          request.requested_by,
          request.status,
          request.is_removal,
          request.assigned_user_id,
          request.assigned_label,
          request.note,
        ])
      : request.id;
  const perChild = new Map<string, CustodyOverrideRequest[]>();
  for (const request of requests) {
    const key = `${request.child_id} ${sentTogether(request)}`;
    perChild.set(key, [...(perChild.get(key) ?? []), request]);
  }

  const groups = new Map<string, CustodyOverrideRequest[]>();
  for (const all of perChild.values()) {
    const runs: CustodyOverrideRequest[][] = [];
    for (const request of [...all].sort((a, b) => a.date.localeCompare(b.date))) {
      const run = runs[runs.length - 1];
      const previous = run?.[run.length - 1].date.slice(0, 10);
      if (previous && nextDay(previous) === request.date.slice(0, 10)) run.push(request);
      else runs.push([request]);
    }
    for (const run of runs) {
      // The same days for another child belong together.
      const key = `${run[0].date} ${run[run.length - 1].date} ${sentTogether(run[0])}`;
      groups.set(key, [...(groups.get(key) ?? []), ...run]);
    }
  }

  return [...groups.values()].map((rows) => {
    const childIds = [...new Set(rows.map((row) => row.child_id))];
    const days = rows.filter((row) => row.child_id === childIds[0]);
    const first = days[0];
    const last = days[days.length - 1];
    const start = first.start_time?.slice(0, 5);
    const end = last.end_time?.slice(0, 5);
    return {
      id: first.id,
      requests: rows,
      childIds,
      range: { from: first.date.slice(0, 10), to: last.date.slice(0, 10) },
      times: start || end ? { start: start ?? "00:00", end: end ?? "00:00" } : null,
    };
  });
}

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
export const peopleToAsk = <T extends { userId: string; age?: number | null; isKid?: boolean }>(
  guardians: readonly T[],
  alreadyAsked: readonly (string | null | undefined)[],
): T[] =>
  guardians.filter(
    (guardian) =>
      !guardian.isKid &&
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
