/**
 * Two parents who started on their own have often added the same child, and not
 * always spelled the same. The app can't know, so it only asks.
 */

type Child = { id: string; name: string };

/** One you added yourself, and the one you share that may be the same child. */
export type Double = { mine: Child; shared: Child; isSameName: boolean };

const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/** As it sounds, more or less: Philip and Filip, Carl and Karl, Zara and Sara. */
const heard = (name: string) =>
  plain(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/c/g, "k")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/(.)\1+/g, "$1");

/** One letter too many, too few, wrong, or two that have changed places. */
const isOneSlip = (one: string, other: string): boolean => {
  if (Math.abs(one.length - other.length) > 1) return false;
  let start = 0;
  while (start < one.length && one[start] === other[start]) start++;
  const a = one.slice(start);
  const b = other.slice(start);
  return (
    a.slice(1) === b.slice(1) ||
    a.slice(1) === b ||
    a === b.slice(1) ||
    (a.length > 1 && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2))
  );
};

/** In a shorter name one letter makes it another name, such as Leo and Lea. */
const SHORTEST = 4;

export const isAlike = (one: string, other: string): boolean => {
  const a = heard(one);
  const b = heard(other);
  if (!a || !b) return false;
  // One of them wrote the surname as well.
  if (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `)) return true;
  return Math.min(a.length, b.length) >= SHORTEST && isOneSlip(a, b);
};

/** The same name first. What is left is matched by names that are nearly the same. */
export function findDoubles(
  /** Only those that nobody else shares. */
  mine: readonly Child[],
  shared: readonly Child[],
  kept: readonly string[] = [],
): Double[] {
  const found: Double[] = [];
  const taken = new Set<string>();
  for (const isSameName of [true, false]) {
    for (const child of mine) {
      if (taken.has(child.id)) continue;
      const other = shared.find(
        ({ id, name }) =>
          !taken.has(id) &&
          (isSameName ? plain(name) === plain(child.name) : isAlike(name, child.name)),
      );
      if (!other) continue;
      taken.add(child.id).add(other.id);
      found.push({ mine: child, shared: other, isSameName });
    }
  }
  // Answered already. Taken all the same, so that neither is compared with another.
  return found.filter((double) => !kept.includes(doubleKey(double)));
}

/** Which two it is about, for remembering that they are not the same child. */
export const doubleKey = ({ mine, shared }: Pick<Double, "mine" | "shared">) =>
  `${mine.id}|${shared.id}`;

export const readKept = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((key) => typeof key === "string") : [];
