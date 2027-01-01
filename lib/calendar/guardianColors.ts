import { PARENT_COLOR_PALETTE } from "@/constants/ParentColors";

type Rgb = [number, number, number];

/** Closer than this, two colours look the same. Nobody can pick one this close to another's. */
const SAME = 65;
/** What the app picks by itself is further away than that from the rest. */
const CLEARLY_DIFFERENT = 110;
/** Tried in this order: far from each other, also for the colour-blind. */
const SUGGESTED = ["#0072B2", "#E69F00", "#1B7837", "#CC79A7", "#666666"];

const toRgb = (color: string): Rgb | null => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim())?.[1];
  return hex
    ? [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb
    : null;
};

const isNear = (one: string, other: string, distance: number) => {
  const [a, b] = [toRgb(one), toRgb(other)];
  if (!a || !b) return one === other;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < distance;
};

/** Whoever already has this colour, or one that looks the same. */
export const whoHasColor = <T extends { color: string | null }>(people: readonly T[], color: string) =>
  people.find((person) => person.color && isNear(person.color, color, SAME));

/**
 * The same people, each in a colour of their own. The one somebody has picked
 * counts, for whoever looks. Who has not picked any is green to themselves, and
 * gets one that is free to others. If two have picked the same, whoever looks
 * keeps theirs. The order of the list does not matter.
 */
export function withDistinctColors<T extends { id: string; color: string | null | undefined }>(
  people: readonly T[],
  currentUserId: string | undefined,
  ownColor: string,
): (Omit<T, "color"> & { color: string })[] {
  const colors = new Map<string, string>();
  const isFree = (color: string, distance: number) =>
    ![...colors.values()].some((used) => isNear(used, color, distance));
  const order = [...people].sort(
    (a, b) =>
      Number(!!b.color) - Number(!!a.color) ||
      Number(b.id === currentUserId) - Number(a.id === currentUserId) ||
      (a.id < b.id ? -1 : 1),
  );
  for (const { id, color: picked } of order) {
    const suggested = [
      ...(id === currentUserId ? [ownColor] : []),
      ...SUGGESTED,
      ...PARENT_COLOR_PALETTE.map(({ value }) => value),
    ];
    colors.set(
      id,
      picked && isFree(picked, SAME)
        ? picked
        : (suggested.find((color) => isFree(color, CLEARLY_DIFFERENT)) ??
            suggested.find((color) => isFree(color, SAME)) ??
            suggested[0]),
    );
  }
  return people.map((person) => ({ ...person, color: colors.get(person.id) ?? ownColor }));
}
