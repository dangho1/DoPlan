import { getDraftsHandover, getDraftsRolling, type CustodyDrafts } from "./calendar/custodyPlan";
import { sameHandover } from "./calendar/handover";
import { sameRolling } from "./calendar/rollingPlan";
import type { WeekPattern } from "./calendar/types";
import { parseDayTimeRanges } from "./calendar/utils";
import type { ContactInsert, RecurringActivity, RecurringActivityInsert, Contact } from "./types";

/** What one child has that another could have as well. */

export type ScheduleRow = {
  user_id: string;
  days_of_week: number[];
  day_time_ranges: unknown;
  week_pattern: string | null;
};

export type ActivityCopy = Omit<RecurringActivityInsert, "id" | "child_id" | "user_id">;
export type ContactCopy = Omit<ContactInsert, "id" | "child_id" | "created_by">;

/** A schedule says which guardian has the child, so both need the same ones. */
export const sameGuardians = (one: readonly string[], other: readonly string[]) =>
  one.length > 0 && one.length === other.length && one.every((id) => other.includes(id));

const pattern = (value: string | null): WeekPattern =>
  value === "odd" || value === "even" ? value : "all";

/**
 * A child's saved schedule as a proposal. Everyone is in it, also those without
 * days, since a proposal only changes the guardians it mentions.
 */
export function scheduleDrafts(
  rows: readonly ScheduleRow[],
  guardianIds: readonly string[],
): CustodyDrafts {
  return Object.fromEntries(
    guardianIds.map((id) => {
      const row = rows.find((item) => item.user_id === id);
      const days = [...new Set(row?.days_of_week ?? [])].sort((a, b) => a - b);
      const saved = parseDayTimeRanges(row?.day_time_ranges);
      return [
        id,
        {
          days,
          dayTimeRanges: {
            ...Object.fromEntries(
              days.map((day) => [day, saved[day] ?? { start: "00:00", end: "23:59" }]),
            ),
            ...(saved.handover && days.length > 0 ? { handover: saved.handover } : {}),
            ...(saved.rolling && days.length > 0 ? { rolling: saved.rolling } : {}),
          },
          weekPattern: days.length > 0 ? pattern(row?.week_pattern ?? null) : "all",
        },
      ];
    }),
  );
}

export const sameDrafts = (one: CustodyDrafts, other: CustodyDrafts) => {
  const ids = Object.keys(one);
  return (
    sameRolling(getDraftsRolling(one), getDraftsRolling(other)) &&
    sameHandover(getDraftsHandover(one), getDraftsHandover(other)) &&
    ids.length === Object.keys(other).length &&
    ids.every((id) => {
      const a = one[id];
      const b = other[id];
      return (
        !!b &&
        a.weekPattern === b.weekPattern &&
        a.days.join() === b.days.join() &&
        a.days.every(
          (day) =>
            a.dayTimeRanges[day].start === b.dayTimeRanges[day].start &&
            a.dayTimeRanges[day].end === b.dayTimeRanges[day].end,
        )
      );
    })
  );
};

const activityKey = (activity: RecurringActivity) => {
  const recurrence = activity.recurrence || "weekly";
  return JSON.stringify([
    activity.activity_name.trim().toLowerCase(),
    recurrence,
    recurrence === "monthly" ? [] : [...activity.days_of_week].sort((a, b) => a - b),
    // A weekly one is the same activity whenever it started.
    recurrence === "weekly" ? null : activity.recurrence_start,
    activity.start_time.slice(0, 5),
    activity.end_time.slice(0, 5),
  ]);
};

/** The activities worth copying: running, agreed on, and not there already. */
export function activitiesToCopy(
  from: readonly RecurringActivity[],
  existing: readonly RecurringActivity[],
): RecurringActivity[] {
  const there = new Set(existing.map(activityKey));
  return from.filter(
    (activity) =>
      activity.is_active !== false &&
      activity.approval_status === "approved" &&
      !there.has(activityKey(activity)),
  );
}

/** Leaves out who made it and who approved it: the copy is asked about anew. */
export const activityCopy = (activity: RecurringActivity): ActivityCopy => ({
  activity_name: activity.activity_name,
  activity_type: activity.activity_type,
  color: activity.color,
  days_of_week: activity.days_of_week,
  start_time: activity.start_time,
  end_time: activity.end_time,
  location: activity.location,
  notes: activity.notes,
  recurrence: activity.recurrence,
  recurrence_start: activity.recurrence_start,
  is_active: true,
});

export const contactCopy = (contact: Contact): ContactCopy => ({
  name: contact.name,
  role: contact.role,
  phone_number: contact.phone_number,
  email: contact.email,
  address: contact.address,
  notes: contact.notes,
});
