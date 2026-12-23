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
export async function fetchPendingOverrideRequests(
  childIds: readonly string[],
): Promise<CustodyOverrideRequest[]> {
  if (childIds.length === 0) return [];

  const { data, error } = await supabase
    .from("custody_override_requests")
    .select(REQUEST_COLUMNS)
    .in("child_id", [...childIds])
    .eq("status", "pending")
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
    .neq("status", "pending")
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
 * Ask the other guardian to approve a day change. A new proposal for a day
 * replaces the requester's own earlier pending one; if the *other* guardian
 * already has one open for that day the unique index rejects it
 * (`23505`) and the caller tells the user to decide that one first.
 */
export async function createOverrideRequest(
  request: NewOverrideRequest,
  userId: string,
) {
  const { error: cancelError } = await supabase
    .from("custody_override_requests")
    .delete()
    .eq("child_id", request.child_id)
    .eq("date", request.date)
    .eq("requested_by", userId)
    .eq("status", "pending");
  if (cancelError) throw cancelError;

  const { error } = await supabase
    .from("custody_override_requests")
    .insert({ ...request, requested_by: userId, status: "pending" });
  if (error) throw error;
}

/** The request was decided, or stopped being yours, while you had it open. */
export class AlreadyDecidedError extends Error {
  constructor() {
    super("custody-request-already-decided");
  }
}

/** Approve or reject a request someone else sent. Throws if already decided. */
export async function decideOverrideRequest(
  requestId: string,
  decision: "approved" | "rejected",
) {
  const { data, error } = await supabase
    .from("custody_override_requests")
    .update({ status: decision })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new AlreadyDecidedError();
  }
}

/** Withdraw a pending request you sent. */
export async function cancelOverrideRequest(requestId: string) {
  const { error } = await supabase
    .from("custody_override_requests")
    .delete()
    .eq("id", requestId)
    .eq("status", "pending");
  if (error) throw error;
}

/**
 * Close a request and send a new one for the same child and day: another time
 * back to whoever asked, or the same question to somebody else. Safe to repeat
 * when the first attempt closed the old request but could not send the new one.
 */
export async function replaceOverrideRequest(
  old: Pick<CustodyOverrideRequest, "id" | "requested_by">,
  next: NewOverrideRequest,
  userId: string,
) {
  const mine = old.requested_by === userId;
  const { data: current, error } = await supabase
    .from("custody_override_requests")
    .select("status, reviewed_by")
    .eq("id", old.id)
    .maybeSingle();
  if (error) throw error;

  const closed = current
    ? current.status === "rejected" && (mine || current.reviewed_by === userId)
    : mine;
  if (current?.status === "pending") {
    // createOverrideRequest withdraws your own pending request itself.
    if (!mine) await decideOverrideRequest(old.id, "rejected");
  } else if (!closed) {
    throw new AlreadyDecidedError();
  }
  await createOverrideRequest(next, userId);
}
