import type { HandoverRule } from "./handover";
import type { SavedRolling } from "./rollingPlan";

export interface CalendarEvent {
  id: string;
  start_time: string;
  end_time: string;
  user_id?: string | null;
  /** Days off have a kind of their own, see `breaks`. */
  event_type?: string | null;
  approval_status?: string;
  /** Who approved or declined it, when someone has (DOP-189). */
  decided_by?: string | null;
  decided_at?: string | null;
  activity_name: string;
  child_id: string;
  notes?: string;
  location?: string;
  color?: string;
  isRecurring?: boolean;
  /** One day of what repeats, called off. */
  isCancelled?: boolean;
}

export interface DayTimeRange {
  start: string;
  end: string;
}

export type WeekPattern = "all" | "odd" | "even";

/** Saved as one JSON value, so what the days share is in there too. */
export interface DayTimeRanges {
  [day: number]: DayTimeRange;
  /** Voluntary, and the same for everyone in the schedule. */
  handover?: HandoverRule;
  /** Takes the place of the days from its start date on. */
  rolling?: SavedRolling;
}

export interface CustodySchedule {
  id: string;
  days_of_week: number[];
  parent_name: string;
  color: string;
  user_id: string;
  day_time_ranges?: DayTimeRanges;
  week_pattern?: WeekPattern;
}

/**
 * A one-off exception to the recurring custody pattern for a single date.
 *
 * - `assigned_user_id` set                          -> an existing guardian has the child
 * - `assigned_user_id` null + `assigned_label` set  -> a non-app person (e.g. "Aunt Lisa")
 * - both null                                       -> nobody has responsibility that day
 *
 * `start_time`/`end_time` are `HH:MM`; both null means the whole day.
 */
export interface CustodyOverride {
  id: string;
  child_id: string;
  date: string;
  assigned_user_id: string | null;
  assigned_label: string | null;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
}

/**
 * A guardian's proposal to change (or remove) the one-off override for a day.
 * It only takes effect once another guardian approves it (DOP-139); approval
 * is applied to `custody_overrides` by a database trigger.
 */
export interface CustodyOverrideRequest {
  id: string;
  child_id: string;
  date: string;
  /** true: ask to remove the existing override for `date`. */
  is_removal: boolean;
  assigned_user_id: string | null;
  assigned_label: string | null;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  requested_by: string | null;
  /** Lapsed: whoever asked deleted their account before anybody answered. */
  status: "pending" | "approved" | "rejected" | "lapsed";
  created_at: string | null;
  /** Only read for answered requests. */
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export type CustodyOverrideAssignment = "parent" | "none" | "other";

export interface CustodyOverrideDraft {
  assignment: CustodyOverrideAssignment;
  parentId: string | null;
  label: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  note: string;
}

export interface CustodyDraft {
  days: number[];
  dayTimeRanges: DayTimeRanges;
  weekPattern: WeekPattern;
}

export interface CustodyScheduleChangeRequest {
  id: string;
  child_id: string;
  requested_by: string;
  proposed_schedules: Record<string, CustodyDraft>;
  status: "pending" | "approved" | "rejected";
  created_at: string | null;
}

export interface RecurringActivity {
  id: string;
  user_id?: string | null;
  approval_status?: string;
  activity_name: string;
  days_of_week: number[];
  recurrence?: string | null;
  recurrence_start?: string | null;
  location?: string | null;
  notes?: string | null;
  start_time: string;
  end_time: string;
  color: string;
  child_id: string;
}

export interface CalendarDayCell {
  date: Date;
  isCurrentMonth: boolean;
}

export interface LaidOutDayEvent {
  event: CalendarEvent;
  startTimeStr: string;
  endTimeStr: string;
  startMinutes: number;
  durationMinutes: number;
  columnIndex: number;
  columnCount: number;
}

