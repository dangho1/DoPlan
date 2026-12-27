import { scheduleDrafts } from "@/lib/copyChild";
import { isFirstSchedule } from "@/lib/scheduleTalk";
import { getCustodySlots, OTHER_PREFIX, type CustodySlot } from "./custodyDay";
import { draftRows, type ScheduleRow } from "./custodyMonth";
import type { CustodyDrafts } from "./custodyPlan";
import type { CustodyOverride } from "./types";
import { formatLocalDateKey, getShiftedDate } from "./utils";

/** A schedule for one child that nobody has answered yet. */
export type WaitingSchedule = {
  rows: ScheduleRow[];
  /** Nothing is agreed on before it, so every day in it waits. */
  isFirst: boolean;
  /** Whom "the other parent" stands for, in what was filled in before they joined. */
  otherParent?: string;
};

type Proposal = {
  child_id: string;
  requested_by: string | null;
  created_at: string | null;
  proposed_schedules: unknown;
};

/** The proposal that waits for an answer, for each child that has one. */
export function getWaitingSchedules(
  proposals: readonly Proposal[],
  schedules: readonly ScheduleRow[],
): Map<string, WaitingSchedule> {
  const latest = new Map<string, Proposal>();
  for (const proposal of proposals) {
    const other = latest.get(proposal.child_id);
    // For a moment there are two, when one is answered with another.
    if (!other || (proposal.created_at ?? "") > (other.created_at ?? "")) {
      latest.set(proposal.child_id, proposal);
    }
  }
  return new Map(
    [...latest].map(([childId, proposal]) => {
      const drafts = (proposal.proposed_schedules ?? {}) as CustodyDrafts;
      const saved = schedules.filter((row) => row.child_id === childId);
      const people = [...new Set([...Object.keys(drafts), ...saved.map((row) => row.user_id)])];
      const agreed = scheduleDrafts(
        saved.map((row) => ({
          ...row,
          day_time_ranges: row.day_time_ranges,
          week_pattern: row.week_pattern ?? null,
        })),
        people,
      );
      const others = people.filter((id) => id !== proposal.requested_by);
      const owners = saved.filter((row) => row.days_of_week.length > 0).map((row) => row.user_id);
      return [
        childId,
        {
          rows: draftRows(drafts, childId),
          isFirst:
            saved.length === 0 ||
            (!!proposal.requested_by &&
              others.length === 1 &&
              isFirstSchedule(agreed, proposal.requested_by, others[0])),
          otherParent:
            people.length === 2 && owners.length === 1
              ? people.find((id) => id !== owners[0])
              : undefined,
        },
      ];
    }),
  );
}

/**
 * What the proposal says about a day that waits for the answer, or null when the
 * day stays as it is whatever the answer is.
 */
export function getWaitingDay(
  childId: string,
  date: Date,
  waiting: WaitingSchedule | undefined,
  schedules: readonly ScheduleRow[],
  overrides: readonly CustodyOverride[],
  today: Date,
): { slots: CustodySlot[]; previous: CustodySlot[]; isSame: boolean } | null {
  const key = formatLocalDateKey(date);
  if (!waiting || key < formatLocalDateKey(today)) return null;
  // A change for that very day is agreed on, and stays.
  if (overrides.some((item) => item.child_id === childId && item.date.slice(0, 10) === key)) {
    return null;
  }
  const slots = getCustodySlots(childId, date, waiting.rows, overrides);
  const { otherParent } = waiting;
  const now = getCustodySlots(childId, date, schedules, overrides).map((slot) => ({
    ...slot,
    owners: slot.owners.map((owner) =>
      otherParent && owner.startsWith(OTHER_PREFIX) ? otherParent : owner,
    ),
  }));
  const isSame = JSON.stringify(slots) === JSON.stringify(now);
  if (isSame && (!waiting.isFirst || slots.length === 0)) return null;
  return {
    slots,
    previous: getCustodySlots(childId, getShiftedDate(date, "prev"), waiting.rows, overrides),
    isSame,
  };
}
