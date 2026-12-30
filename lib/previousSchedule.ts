import { isEmptyCustodyPlan, type CustodyDrafts } from "./calendar/custodyPlan";
import { scheduleDrafts, type ScheduleRow } from "./copyChild";
import { readHouseholdProposal } from "./householdProposal";
import { firstSchedule } from "./scheduleTalk";

/**
 * The custody days from before two parents said that they live together, for
 * when they part again. What they agreed on is kept with their proposals. Days
 * nobody else had approved are put aside on the row they were on.
 */

type Kept = Omit<ScheduleRow, "user_id">;

const keptOn = (row: Kept): Kept | null => {
  const before = (row.day_time_ranges as { before?: Kept } | null)?.before;
  return Array.isArray(before?.days_of_week) && before.days_of_week.length > 0 ? before : null;
};

/** A row without days, that remembers those it had. */
export function putAside(row: Kept) {
  const { days_of_week, day_time_ranges, week_pattern } = row;
  const before = days_of_week.length > 0 ? { days_of_week, day_time_ranges, week_pattern } : keptOn(row);
  return {
    days_of_week: [] as number[],
    day_time_ranges: before ? { before } : {},
    week_pattern: "all",
  };
}

export function previousSchedule(
  child: { id: string; adults: readonly string[] },
  userId: string,
  rows: readonly (ScheduleRow & { child_id: string })[],
  /** Approved, the latest first. */
  approved: readonly { child_id: string; requested_by: string | null; proposed_schedules: unknown }[],
): CustodyDrafts | null {
  // An approval replaces the rows, so what is put aside on one is newer.
  const aside = rows.flatMap((row) => {
    const kept = row.child_id === child.id ? keptOn(row) : null;
    return kept ? [{ ...kept, user_id: row.user_id }] : [];
  });
  const others = child.adults.filter((id) => id !== userId);
  if (aside.length > 0) {
    const drafts = scheduleDrafts(aside, child.adults);
    if (!isEmptyCustodyPlan(drafts)) {
      return (
        (others.length === 1 ? firstSchedule(drafts, userId, others[0])?.drafts : null) ?? drafts
      );
    }
  }
  const last = approved.find(({ child_id, requested_by, proposed_schedules }) => {
    const drafts = (proposed_schedules ?? {}) as CustodyDrafts;
    return (
      child_id === child.id &&
      !isEmptyCustodyPlan(drafts) &&
      !readHouseholdProposal(drafts, requested_by) &&
      // Not one with somebody who has left since.
      Object.entries(drafts).every(
        ([id, draft]) => draft.days.length === 0 || child.adults.includes(id),
      )
    );
  });
  if (!last) return null;
  const drafts = last.proposed_schedules as CustodyDrafts;
  return Object.fromEntries(
    child.adults.map((id) => [
      id,
      drafts[id] ?? { days: [], dayTimeRanges: {}, weekPattern: "all" as const },
    ]),
  );
}
