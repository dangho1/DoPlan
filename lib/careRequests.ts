import type { RequestTimes } from "@/lib/calendar/custodyRequests";
import type { OverrideRange } from "@/lib/calendar/overrideRange";

/** One for each day, the way changes in the calendar are stored. */
export type CareDay = { date: string; start_time: string | null; end_time: string | null };

/** "Can you have DoDo Friday to Sunday?", asked in a chat. */
export type CareRequest = {
  id: string;
  requested_by: string;
  child_ids: string[];
  child_names: string;
  days: CareDay[];
  note: string | null;
  status: "open" | "accepted" | "cancelled";
  accepted_by: string | null;
  declined_by: string[];
  /** How it goes with the other guardians, when they have to approve it. */
  approval: "pending" | "rejected" | null;
};

/** The first and the last day, and from when on the first until when on the last. */
export function getCareSpan(days: readonly CareDay[]): {
  range: OverrideRange;
  times: RequestTimes | null;
} {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = first?.start_time?.slice(0, 5);
  const end = last?.end_time?.slice(0, 5);
  return {
    range: { from: first?.date ?? "", to: last?.date ?? "" },
    times: start || end ? { start: start ?? "00:00", end: end ?? "00:00" } : null,
  };
}

export type CareView =
  /** Still open: may this person say yes or no? */
  | { state: "open"; canAnswer: boolean; saidNo: boolean }
  /** Everyone who was asked has said no. */
  | { state: "nobody" }
  | { state: "accepted" | "waiting" | "rejected" | "cancelled" | "past" };

/** What a question looks like to one of those in the chat. */
export function getCareView(
  care: CareRequest,
  {
    userId,
    memberIds,
    kidOf,
    today,
  }: {
    userId: string | undefined;
    /** Everyone in the chat. */
    memberIds: readonly string[];
    /** The children this user is linked to as a child themselves. */
    kidOf: readonly string[];
    today: string;
  },
): CareView {
  if (care.status === "cancelled") return { state: "cancelled" };
  if (care.status === "accepted") {
    return {
      state:
        care.approval === "pending"
          ? "waiting"
          : care.approval === "rejected"
            ? "rejected"
            : "accepted",
    };
  }
  if (getCareSpan(care.days).range.to < today) return { state: "past" };
  const asked = memberIds.filter((id) => id !== care.requested_by);
  if (
    care.requested_by === userId &&
    asked.length > 0 &&
    asked.every((id) => care.declined_by.includes(id))
  ) {
    return { state: "nobody" };
  }
  return {
    state: "open",
    canAnswer:
      !!userId &&
      care.requested_by !== userId &&
      !care.child_ids.some((id) => kidOf.includes(id)),
    saidNo: !!userId && care.declined_by.includes(userId),
  };
}
