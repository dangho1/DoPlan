/**
 * Whoever changes to "we live together" stops seeing the custody schedule. The
 * other parent, who still uses it, is asked whether that is ok.
 */
type Guardian = {
  userId: string;
  name: string;
  isKid?: boolean;
  householdAskedAt: string | null;
  householdAnswer: "yes" | "no" | null;
};

export type HouseholdChange<T extends Guardian = Guardian> = {
  other: T;
  children: { id: string; name: string }[];
  askedAt: string;
  answer: "yes" | "no" | null;
};

/** What others have asked me and I have not answered, and what I have asked. One per person. */
export function getHouseholdChanges<T extends Guardian>(
  userId: string,
  children: readonly { id: string; name: string }[],
  guardians: Record<string, T[]>,
): { toAnswer: HouseholdChange<T>[]; mine: HouseholdChange<T>[] } {
  const toAnswer = new Map<string, HouseholdChange<T>>();
  const mine = new Map<string, HouseholdChange<T>>();
  const add = (
    list: Map<string, HouseholdChange<T>>,
    other: T,
    { householdAskedAt: askedAt, householdAnswer: answer }: T,
    child: { id: string; name: string },
  ) => {
    if (!askedAt) return;
    const change = list.get(other.userId) ?? { other, children: [], askedAt, answer };
    change.children.push({ id: child.id, name: child.name.trim() });
    list.set(other.userId, change);
  };

  for (const child of children) {
    const adults = (guardians[child.id] ?? []).filter(({ isKid }) => !isKid);
    const me = adults.find((adult) => adult.userId === userId);
    const other = adults.find((adult) => adult.userId !== userId);
    // With more parents than two there is nobody to say yes for all of them.
    if (adults.length !== 2 || !me || !other) continue;
    if (!other.householdAnswer) add(toAnswer, other, other, child);
    add(mine, other, me, child);
  }
  return { toAnswer: [...toAnswer.values()], mine: [...mine.values()] };
}
