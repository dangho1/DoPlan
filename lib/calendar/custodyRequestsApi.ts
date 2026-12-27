import { supabase } from "@/lib/supabase";
import type { CustodyOverrideRequest } from "./types";

const REQUEST_COLUMNS =
  "id, child_id, date, is_removal, assigned_user_id, assigned_label, start_time, end_time, note, requested_by, status, created_at";

/** Postgres "relation does not exist" / PostgREST "not in schema cache". */
export const isMissingRequestsTableError = (error: unknown) => {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: string; message?: string };
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    (message ?? "").includes("custody_override_requests")
  );
};

/**
 * Pending day-change requests for the given children. Resolves to an empty
 * list when the migration has not been applied yet, so the calendar keeps
 * working without it.
 */
export const fetchPendingOverrideRequests = (childIds: readonly string[]) =>
  fetchUnansweredRequests(childIds, "pending");

/** Those nobody can answer any more, since whoever asked deleted their account. */
export const fetchLapsedOverrideRequests = (childIds: readonly string[]) =>
  fetchUnansweredRequests(childIds, "lapsed");

async function fetchUnansweredRequests(
  childIds: readonly string[],
  status: "pending" | "lapsed",
): Promise<CustodyOverrideRequest[]> {
  if (childIds.length === 0) return [];

  const { data, error } = await supabase
    .from("custody_override_requests")
    .select(REQUEST_COLUMNS)
    .in("child_id", [...childIds])
    .eq("status", status)
    .order("date", { ascending: true });

  if (error) {
    if (isMissingRequestsTableError(error)) return [];
    throw error;
  }
  return (data ?? []) as CustodyOverrideRequest[];
}

/** Answered requests for the given children, sent by anyone since `since`. */
export async function fetchAnsweredOverrideRequests(
  childIds: readonly string[],
  since: Date,
): Promise<CustodyOverrideRequest[]> {
  if (childIds.length === 0) return [];

  const { data, error } = await supabase
    .from("custody_override_requests")
    .select(`${REQUEST_COLUMNS}, reviewed_by, reviewed_at`)
    .in("child_id", [...childIds])
    .in("status", ["approved", "rejected"])
    .gte("reviewed_at", since.toISOString());

  if (error) {
    if (isMissingRequestsTableError(error)) return [];
    throw error;
  }
  return (data ?? []) as CustodyOverrideRequest[];
}

export type NewOverrideRequest = Pick<
  CustodyOverrideRequest,
  | "child_id"
  | "date"
  | "is_removal"
  | "assigned_user_id"
  | "assigned_label"
  | "start_time"
  | "end_time"
  | "note"
>;

/**
 * Ask the other guardian to approve a change, for one or more children and
 * days. Everything is saved in one statement: all of it or nothing, and with
 * the same `created_at`, which is how it is shown as one request.
 *
 * It replaces the requester's own earlier pending requests for those days. If
 * someone else already has one open for any of them this throws `23505`, and
 * the caller tells the user to decide that one first.
 */
export async function createOverrideRequests(
  requests: readonly NewOverrideRequest[],
  userId: string,
) {
  if (requests.length === 0) return;
  const childIds = [...new Set(requests.map((request) => request.child_id))];
  const dates = [...new Set(requests.map((request) => request.date))];
  const isAsked = (row: { child_id: string; date: string }) =>
    requests.some(
      (request) =>
        request.child_id === row.child_id && request.date.slice(0, 10) === row.date.slice(0, 10),
    );

  // Looked up first, so your own request is not withdrawn for nothing.
  const { data: pending, error: pendingError } = await supabase
    .from("custody_override_requests")
    .select("id, child_id, date, requested_by")
    .in("child_id", childIds)
    .in("date", dates)
    .eq("status", "pending");
  if (pendingError) throw pendingError;
  const replaced = (pending ?? []).filter(isAsked);
  if (replaced.some((row) => row.requested_by !== userId)) {
    throw Object.assign(new Error("Another request is waiting for these days"), {
      code: "23505",
    });
  }

  if (replaced.length > 0) {
    const { error: cancelError } = await supabase
      .from("custody_override_requests")
      .delete()
      .in("id", replaced.map((row) => row.id))
      .eq("requested_by", userId)
      .eq("status", "pending");
    if (cancelError) throw cancelError;
  }

  const { error } = await supabase
    .from("custody_override_requests")
    .insert(
      requests.map((request) => ({ ...request, requested_by: userId, status: "pending" })),
    );
  if (error) throw error;
}

/**
 * Whether anybody has to say yes first. When nobody wants to be asked, the
 * database applies the change right away.
 */
export async function isWaitingForApproval(
  requests: readonly Pick<NewOverrideRequest, "child_id" | "date">[],
  userId: string,
): Promise<boolean> {
  const pending = await fetchPendingOverrideRequests([
    ...new Set(requests.map((request) => request.child_id)),
  ]);
  return pending.some(
    (row) =>
      row.requested_by === userId &&
      requests.some(
        (request) =>
          request.child_id === row.child_id && request.date.slice(0, 10) === row.date.slice(0, 10),
      ),
  );
}

/** The request was decided, or stopped being yours, while you had it open. */
export class AlreadyDecidedError extends Error {
  constructor() {
    super("custody-request-already-decided");
  }
}

/** Approve or reject what someone else sent. Throws if already decided. */
export async function decideOverrideRequests(
  requestIds: readonly string[],
  decision: "approved" | "rejected",
) {
  const { data, error } = await supabase
    .from("custody_override_requests")
    .update({ status: decision })
    .in("id", [...requestIds])
    .eq("status", "pending")
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new AlreadyDecidedError();
  }
}

/** Withdraw pending requests you sent. */
export async function cancelOverrideRequests(requestIds: readonly string[]) {
  const { error } = await supabase
    .from("custody_override_requests")
    .delete()
    .in("id", [...requestIds])
    .eq("status", "pending");
  if (error) throw error;
}

/**
 * Close a request and send a new one for the same children and days: another
 * time back to whoever asked, or the same question to somebody else. Safe to
 * repeat when the first attempt closed the old one but could not send the new.
 */
export async function replaceOverrideRequests(
  old: readonly Pick<CustodyOverrideRequest, "id" | "requested_by">[],
  next: readonly NewOverrideRequest[],
  userId: string,
) {
  const mine = old.every((request) => request.requested_by === userId);
  const { data, error } = await supabase
    .from("custody_override_requests")
    .select("id, status, reviewed_by")
    .in("id", old.map((request) => request.id));
  if (error) throw error;

  const current = data ?? [];
  const pending = current.filter((row) => row.status === "pending");
  const closed =
    (mine || current.length === old.length) &&
    current.every(
      (row) =>
        row.status === "pending" ||
        (row.status === "rejected" && (mine || row.reviewed_by === userId)),
    );
  if (!closed) throw new AlreadyDecidedError();

  const ids = pending.map((row) => row.id);
  if (ids.length > 0 && !mine) await decideOverrideRequests(ids, "rejected");
  // Your own are withdrawn here, day by day; what is left had no day in the new one.
  await createOverrideRequests(next, userId);
  if (ids.length > 0 && mine) await cancelOverrideRequests(ids);
  return { waiting: await isWaitingForApproval(next, userId).catch(() => true) };
}
