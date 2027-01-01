import { getLevel, type ChangeKind, type ChangePreferences } from "@/lib/changeLevels";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { groupSentTogether } from "@/lib/sentTogether";

export type ChangeRow = {
  id: string;
  child_id: string;
  user_id: string;
  approved_by: string | null;
  kind: string;
  action: string;
  subject: string;
  details: unknown;
  created_at: string;
};

export type ChangeDetails = {
  date?: string;
  assigned_user_id?: string;
  assigned_label?: string;
  start_time?: string;
  occurrence_date?: string;
  is_cancelled?: boolean;
  amount?: number;
  due_date?: string;
};

/** One thing somebody did, however many children and days it was for. */
export type Change = {
  id: string;
  kind: ChangeKind;
  action: "added" | "changed" | "removed" | "paid";
  subject: string;
  userId: string;
  childIds: string[];
  /** The first and last day of a change of responsibility. */
  days: { from: string; to: string } | null;
  details: ChangeDetails;
  createdAt: string;
};

/** What others did, newest first. What you approved you already know about. */
export function getChanges(rows: readonly ChangeRow[], userId: string | undefined): Change[] {
  const news = rows.filter((row) => row.user_id !== userId && row.approved_by !== userId);
  return groupSentTogether(news, (row) => {
    const { date: _date, ...rest } = (row.details ?? {}) as ChangeDetails;
    // Days over midnight have different times, but are one change all the same.
    const same = row.kind === "custody_day" ? [rest.assigned_user_id, rest.assigned_label] : rest;
    return JSON.stringify([row.created_at, row.user_id, row.kind, row.action, row.subject, same]);
  })
    .map((group): Change => {
      const [first] = group;
      const details = (first.details ?? {}) as ChangeDetails;
      const days = group
        .flatMap((row) => (row.details as ChangeDetails | null)?.date ?? [])
        .sort();
      return {
        id: first.id,
        kind: first.kind as ChangeKind,
        action: first.action as Change["action"],
        subject: first.subject,
        userId: first.user_id,
        childIds: [...new Set(group.map((row) => row.child_id))],
        days: days.length > 0 ? { from: days[0], to: days[days.length - 1] } : null,
        details,
        createdAt: first.created_at,
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** What to be told about, and what was chosen to be in the list only. */
export function splitByNotice(
  changes: readonly Change[],
  preferences: ChangePreferences | undefined,
): { told: Change[]; quiet: Change[] } {
  const isQuiet = ({ kind }: Change) => getLevel(preferences, kind) === "list";
  return {
    told: changes.filter((change) => !isQuiet(change)),
    quiet: changes.filter(isQuiet),
  };
}

/** Newest day first, as the list shows them. */
export function groupByDay(changes: readonly Change[]): { day: string; changes: Change[] }[] {
  const days = new Map<string, Change[]>();
  for (const change of changes) {
    const day = formatLocalDateKey(new Date(change.createdAt));
    days.set(day, [...(days.get(day) ?? []), change]);
  }
  return [...days].map(([day, list]) => ({ day, changes: list }));
}
