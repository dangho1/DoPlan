/**
 * Child benefit, maintenance and other support is money one of them passes on to
 * the other. It is saved as an expense that whoever gets the money has "paid" and
 * whoever pays stands for all of, so it is owed like anything else. But nothing
 * has been bought, so it is not part of what the children have cost.
 */
export const SUPPORT_CATEGORY = "support";

export const isSupport = (expense: { category?: string | null }) =>
  expense.category === SUPPORT_CATEGORY;
