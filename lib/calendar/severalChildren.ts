/** Ticks a child on or off. The last one stays: a change is always for somebody. */
export const toggleChild = (selected: string[], id: string): string[] => {
  if (!selected.includes(id)) return [...selected, id];
  return selected.length > 1 ? selected.filter((item) => item !== id) : selected;
};

/** The guardians every one of these children has, in the first child's order. */
export const sharedGuardianIds = (guardiansPerChild: string[][]): string[] => {
  const [first = [], ...others] = guardiansPerChild;
  return first.filter((id) => others.every((guardians) => guardians.includes(id)));
};

/**
 * The calendar's filter, where an empty list stands for every child. Taking
 * away the last one, or adding the last one missing, shows them all again.
 */
export const toggleShownChild = (shown: string[], id: string, all: string[]): string[] => {
  const next = shown.includes(id) ? shown.filter((item) => item !== id) : [...shown, id];
  return all.every((item) => next.includes(item)) ? [] : next;
};
