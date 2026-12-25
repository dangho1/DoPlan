import { PARENT_COLOR_PALETTE } from "@/constants/ParentColors";

type Rgb = [number, number, number];

/** Closer than this, two colours are hard to tell apart side by side. */
const MIN_DISTANCE = 110;
/** Tried in this order: far from each other, also for the colour-blind. */
const REPLACEMENTS = ["#E69F00", "#0072B2", "#1B7837", "#CC79A7", "#666666"];

const toRgb = (color: string): Rgb | null => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim())?.[1];
  return hex
    ? [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb
    : null;
};

const isNear = (one: string, other: string) => {
  const [a, b] = [toRgb(one), toRgb(other)];
  if (!a || !b) return one === other;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < MIN_DISTANCE;
};

/**
 * The same people, but never two in the same colour. Whoever looks keeps
 * theirs, and only somebody whose colour is taken gets another one. The order
 * of the list does not matter, so everybody looks the same on every page.
 */
export function withDistinctColors<T extends { id: string; color: string }>(
  people: readonly T[],
  currentUserId: string | undefined,
): T[] {
  const colors = new Map<string, string>();
  const isFree = (color: string) => ![...colors.values()].some((used) => isNear(used, color));
  for (const { id, color } of [...people].sort(
    (a, b) =>
      Number(b.id === currentUserId) - Number(a.id === currentUserId) || (a.id < b.id ? -1 : 1),
  )) {
    const free = [color, ...REPLACEMENTS, ...PARENT_COLOR_PALETTE.map(({ value }) => value)].find(
      isFree,
    );
    colors.set(id, free ?? color);
  }
  return people.map((person) => ({ ...person, color: colors.get(person.id) ?? person.color }));
}

/** Black or white, whichever is easier to read on the colour. */
export function readableOn(color: string): "#FFFFFF" | "#141A17" {
  const rgb = toRgb(color);
  if (!rgb) return "#FFFFFF";
  const [r, g, b] = rgb.map((value) => {
    const part = value / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.06 ? "#FFFFFF" : "#141A17";
}
