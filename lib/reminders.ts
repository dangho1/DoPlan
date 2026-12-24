/** What a reminder can be about; the same names as in `request_reminders.sql`. */
export type ReminderKind =
  | "custody_day"
  | "custody_schedule"
  | "event"
  | "activity"
  | "child_invite"
  | "friend";

const REMIND_AFTER_MS = 24 * 60 * 60 * 1000;

export type ReminderStatus = {
  canRemind: boolean;
  /** When the next reminder can be sent. */
  nextAt: Date;
  /** Whole days since it was asked, by the calendar. */
  waitedDays: number;
};

/**
 * A request can be brought up again a day after it was sent, and then once a
 * day. The database holds to the same rule.
 */
export function getReminderStatus(
  askedAt: string,
  remindedAt: string | null | undefined,
  now: Date,
): ReminderStatus {
  const asked = new Date(askedAt);
  const last = remindedAt ? Math.max(asked.getTime(), Date.parse(remindedAt)) : asked.getTime();
  const nextAt = new Date(last + REMIND_AFTER_MS);
  const midnight = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return {
    canRemind: nextAt <= now,
    nextAt,
    waitedDays: Math.max(0, Math.round((midnight(now) - midnight(asked)) / REMIND_AFTER_MS)),
  };
}
