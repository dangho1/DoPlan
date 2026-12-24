/** What the others can change, and what you want to happen then. */
export const CHANGE_KINDS = [
  "custody_schedule",
  "custody_day",
  "activity",
  "expense",
  "todo",
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** Approve it first, get a notification, or only see it in the list. */
export type ChangeLevel = "approve" | "notify" | "list";

const APPROVAL_COLUMNS = {
  custody_schedule: "custody_schedules_require_approval",
  custody_day: "custody_days_require_approval",
  activity: "activities_require_approval",
} as const;

export type ChangePreferences = {
  activities_require_approval?: boolean;
  custody_days_require_approval?: boolean;
  custody_schedules_require_approval?: boolean;
  muted?: string[];
};

const approvalColumn = (kind: ChangeKind) =>
  kind in APPROVAL_COLUMNS ? APPROVAL_COLUMNS[kind as keyof typeof APPROVAL_COLUMNS] : null;

export const canRequireApproval = (kind: ChangeKind) => approvalColumn(kind) !== null;

export function getLevel(preferences: ChangePreferences | undefined, kind: ChangeKind): ChangeLevel {
  const column = approvalColumn(kind);
  if (column && (preferences?.[column] ?? true)) return "approve";
  return preferences?.muted?.includes(kind) ? "list" : "notify";
}

/** What to save. Only what differs, so what the database does not know yet is left out. */
export function getLevelPatch(
  preferences: ChangePreferences | undefined,
  kind: ChangeKind,
  level: ChangeLevel,
): ChangePreferences {
  const patch: ChangePreferences = {};
  const column = approvalColumn(kind);
  if (column && (preferences?.[column] ?? true) !== (level === "approve")) {
    patch[column] = level === "approve";
  }
  const muted = preferences?.muted ?? [];
  if (muted.includes(kind) !== (level === "list")) {
    patch.muted = level === "list" ? [...muted, kind] : muted.filter((other) => other !== kind);
  }
  return patch;
}
