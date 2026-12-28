/**
 * What moves the responsibility on a day the child changes hands. Events, not
 * times: school starts and ends at different hours on different days.
 */
export type HandoverKind =
  /** Not agreed yet, so the days change at midnight as they always have. */
  | "none"
  | "schoolStart"
  | "schoolEnd"
  | "custom"
  | "afterCare"
  | "activity"
  | "broughtHome"
  | "collectedHome";

export type HandoverRule = {
  kind: HandoverKind;
  /** HH:MM, used by "custom". */
  time: string;
  /** What the guardians agreed on, in their own words. */
  note: string;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A saved rule, or null when there is none or it makes no sense. */
export function readHandover(value: unknown): HandoverRule | null {
  if (!value || typeof value !== "object") return null;
  const { kind, time, note } = value as Partial<Record<keyof HandoverRule, unknown>>;
  const known = [...MAIN_HANDOVERS, ...MORE_HANDOVERS].find((option) => option === kind);
  if (!known || typeof time !== "string" || !TIME.test(time)) return null;
  return { kind: known, time, note: typeof note === "string" ? note : "" };
}

/** What two rules have in common is what matters: the time only counts for "custom". */
export const sameHandover = (one: HandoverRule | null, other: HandoverRule | null) => {
  const key = (rule: HandoverRule | null) =>
    !rule || rule.kind === "none"
      ? ""
      : JSON.stringify([rule.kind, rule.kind === "custom" ? rule.time : "", rule.note.trim()]);
  return key(one) === key(other);
};

export const DEFAULT_HANDOVER: HandoverRule = { kind: "none", time: "17:00", note: "" };

export const MAIN_HANDOVERS = ["schoolStart", "schoolEnd", "custom"] as const;
export const MORE_HANDOVERS = ["afterCare", "activity", "broughtHome", "collectedHome"] as const;

export type HandoverOption = (typeof MAIN_HANDOVERS)[number] | (typeof MORE_HANDOVERS)[number];

export const isMoreHandover = (kind: HandoverKind) =>
  (MORE_HANDOVERS as readonly HandoverKind[]).includes(kind);

/**
 * Requests have no column for the handover, so it goes first in the note, where
 * whoever approves can read it. `prefix` starts the line, and an earlier line
 * with the same start is replaced.
 */
export const addHandoverToNote = (note: string, prefix: string, handover: string | null) =>
  (handover === null
    ? note
    : [
        `${prefix} ${handover}`,
        ...note.split("\n").filter((line) => !line.startsWith(prefix)),
      ].join("\n")
  ).trim();

/**
 * The other way around: the choice in a note, and the rest of it. `prefixes` and
 * `labels` are the same words in every language. Null when there is no choice in it.
 */
export function readHandoverInNote(
  note: string,
  prefixes: readonly string[],
  labels: Record<HandoverOption, readonly string[]>,
): { rule: HandoverRule; rest: string } | null {
  const lines = note.split("\n");
  const index = lines.findIndex((line) => prefixes.some((prefix) => line.startsWith(prefix)));
  if (index < 0) return null;
  const prefix = prefixes.find((start) => lines[index].startsWith(start)) ?? "";
  const text = lines[index].slice(prefix.length).trim();
  const kind = [...MAIN_HANDOVERS, ...MORE_HANDOVERS].find((option) =>
    labels[option].some((label) => text.startsWith(label.split("{time}")[0])),
  );
  if (!kind) return null;
  const time = kind === "custom" ? text.match(/([01]\d|2[0-3]):[0-5]\d/)?.[0] : undefined;
  return {
    rule: { ...DEFAULT_HANDOVER, kind, ...(time ? { time } : null) },
    rest: lines.filter((_, line) => line !== index).join("\n").trim(),
  };
}

/** Adds whoever had the child the day before to each day it changes hands. */
export const splitHandovers = (week: string[][], before: string[]): string[][] =>
  week.map((owners, day) => {
    const previous = day === 0 ? before : week[day - 1];
    return owners.length === 1 && previous.length === 1 && owners[0] !== previous[0]
      ? [previous[0], owners[0]]
      : owners;
  });

/**
 * A day the child changes hands, preferably a school day. `index` counts from
 * the Monday the days start on; -1 when nobody takes over from anyone.
 */
export function findHandover(days: string[][]): number {
  const changes = days.flatMap((owners, index) => {
    const previous = days[index - 1];
    return previous?.length === 1 && owners.length === 1 && owners[0] !== previous[0]
      ? [index]
      : [];
  });
  return changes.find((index) => index % 7 < 5) ?? changes[0] ?? -1;
}
