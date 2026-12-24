/** What someone has laid out more (or less) than their share. */
export type Balance = { userId: string; name: string; amount: number };
export type Debt = { from: Balance; to: Balance; amount: number };

const EPSILON = 0.01;

const PAYMENT_STATUSES = [
  // Asked for, and what became of that.
  "requested",
  "refused",
  "cancelled",
  // Paid, and whether the money has arrived.
  "pending",
  "confirmed",
  "declined",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

type AboutChildren = { child_id?: string | null; child_ids?: string[] | null };

/** The children a payment is about: none, one or several. */
export const getPaymentChildren = (payment: AboutChildren): string[] =>
  payment.child_ids?.length ? payment.child_ids : payment.child_id ? [payment.child_id] : [];

/** The part of a payment that belongs to each child. */
export const getChildPart = (payment: AboutChildren & { amount: number }): number =>
  payment.amount / Math.max(1, getPaymentChildren(payment).length);

/** Only the word of whoever was to get the money makes a payment certain. */
export function getPaymentStatus(payment: {
  status?: string | null;
  created_by: string;
  to_user_id: string;
}): PaymentStatus {
  const status = PAYMENT_STATUSES.find((value) => value === payment.status);
  if (status) return status;
  // expense_payments.sql has not been run yet.
  return payment.created_by === payment.to_user_id ? "confirmed" : "pending";
}

/** Whether whoever paid for it has said that the others have paid their part. */
export const isExpenseSettled = (
  expense: { paid: boolean | null; paid_confirmed_by?: string | null },
  payerId: string | null,
) => !!expense.paid && !!payerId && expense.paid_confirmed_by === payerId;

/** Whoever decides over an expense: the payer, or who added it for someone outside the app. */
export const getExpenseOwner = (
  expense: { payer_user_id: string | null; user_id: string },
  memberIds: readonly string[],
): string | null =>
  [expense.payer_user_id, expense.user_id].find((id) => !!id && memberIds.includes(id)) ?? null;

/** Money paid between the parents evens out what they have laid out. */
export function applyPayments(
  balances: readonly Balance[],
  payments: readonly ({ from_user_id: string; to_user_id: string; amount: number } & AboutChildren)[],
): Balance[] {
  const known = new Set(balances.map(({ userId }) => userId));
  const between = payments.filter((p) => known.has(p.from_user_id) && known.has(p.to_user_id));
  return balances.map((balance) => ({
    ...balance,
    amount: between.reduce(
      (sum, payment) =>
        sum +
        (payment.from_user_id === balance.userId ? getChildPart(payment) : 0) -
        (payment.to_user_id === balance.userId ? getChildPart(payment) : 0),
      balance.amount,
    ),
  }));
}

/** Who pays whom to be even, in whole cents. */
export function getDebts(balances: readonly Balance[]): Debt[] {
  const creditors = balances
    .filter(({ amount }) => amount > EPSILON)
    .map((person) => ({ person, left: person.amount }))
    .sort((a, b) => b.left - a.left);
  const debtors = balances
    .filter(({ amount }) => amount < -EPSILON)
    .map((person) => ({ person, left: -person.amount }))
    .sort((a, b) => b.left - a.left);

  const debts: Debt[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    const [debtor] = debtors;
    const [creditor] = creditors;
    const amount = Math.min(debtor.left, creditor.left);
    if (amount > EPSILON) {
      debts.push({ from: debtor.person, to: creditor.person, amount: Math.round(amount * 100) / 100 });
    }
    debtor.left -= amount;
    creditor.left -= amount;
    if (debtor.left <= EPSILON) debtors.shift();
    if (creditor.left <= EPSILON) creditors.shift();
  }
  return debts;
}

type SharedExpense = {
  amount: number;
  paid: boolean | null;
  paid_confirmed_by?: string | null;
  payerId: string | null;
  shared_with?: string[] | null;
  /** What each of them pays, when it is not split equally. */
  share_weights?: unknown;
};

/** Who splits an expense equally: those chosen, else everyone who shares the child. */
export function getSharers(
  sharedWith: readonly string[] | null | undefined,
  memberIds: readonly string[],
): readonly string[] {
  const sharers = memberIds.filter((id) => sharedWith?.includes(id));
  return sharers.length > 0 ? sharers : memberIds;
}

/** How much of an expense each of them stands for, as parts of 1. */
export function getShares(
  expense: Pick<SharedExpense, "shared_with" | "share_weights">,
  memberIds: readonly string[],
): { id: string; part: number }[] {
  const weights = (expense.share_weights ?? {}) as Record<string, unknown>;
  const weighted = memberIds
    .map((id) => ({ id, weight: Number(weights[id]) }))
    .filter(({ weight }) => Number.isFinite(weight) && weight > 0);
  const sum = weighted.reduce((total, { weight }) => total + weight, 0);
  if (sum > 0) return weighted.map(({ id, weight }) => ({ id, part: weight / sum }));
  const sharers = getSharers(expense.shared_with, memberIds);
  return sharers.map((id) => ({ id, part: 1 / sharers.length }));
}

/** What is left for the last one when the others have said what they pay. Null when it does not add up. */
export function getRemainder(total: number, amounts: readonly (number | null)[]): number | null {
  let left = Math.round(total * 100);
  for (const amount of amounts) {
    if (amount === null) return null;
    left -= Math.round(amount * 100);
  }
  return left < 0 ? null : left / 100;
}

/** The part of an expense that others owe whoever paid for it. */
export function getOthersShare(expense: SharedExpense, memberIds: readonly string[]): number {
  return getShares(expense, memberIds)
    .filter(({ id }) => id !== expense.payerId)
    .reduce((sum, { part }) => sum + expense.amount * part, 0);
}

/** What everyone has laid out more, or less, than their part of what is not settled. */
export function getBalances(
  members: readonly { userId: string; name: string }[],
  expenses: readonly SharedExpense[],
  payments: readonly (Parameters<typeof applyPayments>[1][number] &
    Parameters<typeof getPaymentStatus>[0])[],
): Balance[] {
  const memberIds = members.map(({ userId }) => userId);
  const amounts = new Map(memberIds.map((id) => [id, 0]));
  const add = (id: string, amount: number) => amounts.set(id, (amounts.get(id) ?? 0) + amount);
  for (const expense of expenses) {
    // Paid by someone who does not share the child: nobody here is owed.
    if (!expense.payerId || !amounts.has(expense.payerId)) continue;
    if (isExpenseSettled(expense, expense.payerId)) continue;
    add(expense.payerId, expense.amount);
    for (const { id, part } of getShares(expense, memberIds)) add(id, -expense.amount * part);
  }
  return applyPayments(
    members.map((member) => ({ ...member, amount: amounts.get(member.userId) ?? 0 })),
    payments.filter((payment) => getPaymentStatus(payment) === "confirmed"),
  );
}

/** "1 250,50" as a number, or null when it is not a sum of money. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/\s/g, "").replace(",", ".");
  const value = /^\d+(\.\d*)?$/.test(clean) ? Math.round(Number(clean) * 100) / 100 : 0;
  return value > 0 ? value : null;
}

/** Whether a payment waits for this person: to pay, or to say the money has arrived. */
export function isPaymentToAnswer(
  payment: Parameters<typeof getPaymentStatus>[0] & { from_user_id: string },
  userId: string | undefined,
): boolean {
  const status = getPaymentStatus(payment);
  return (
    (status === "requested" && payment.from_user_id === userId) ||
    (status === "pending" && payment.to_user_id === userId)
  );
}

/** Asked for, or paid but not confirmed: it must not be asked for or paid again. */
export function getOpenPayments<
  Payment extends Parameters<typeof getPaymentStatus>[0] & { from_user_id: string },
>(payments: readonly Payment[], debt: Debt): Payment[] {
  return payments.filter(
    (payment) =>
      ["requested", "pending"].includes(getPaymentStatus(payment)) &&
      payment.from_user_id === debt.from.userId &&
      payment.to_user_id === debt.to.userId,
  );
}

/** What is left of a debt when the open payments have been taken off. */
export function getRest(debt: Debt, open: readonly (AboutChildren & { amount: number })[]): Debt {
  const left = open.reduce((sum, payment) => sum - getChildPart(payment), debt.amount);
  return { ...debt, amount: Math.max(0, Math.round(left * 100) / 100) };
}

/** How a cost is split, as it is filled in. */
export type SplitChoice = {
  sharers: readonly string[];
  /** What each of them pays, as typed. Null when they split it equally. */
  parts: Record<string, string> | null;
};

/** The others say what they pay, and the last one, preferably you, stands for the rest. */
export function getSplit(
  { sharers, parts }: SplitChoice,
  amount: number | null,
  userId: string | undefined,
) {
  const uneven = parts !== null && sharers.length > 1;
  const lastSharer = userId && sharers.includes(userId) ? userId : sharers[0];
  const typed = (id: string) => (parts?.[id]?.trim() === "0" ? 0 : parseAmount(parts?.[id] ?? ""));
  const remainder = uneven
    ? getRemainder(amount ?? 0, sharers.filter((id) => id !== lastSharer).map(typed))
    : null;
  const weights =
    uneven && remainder !== null
      ? Object.fromEntries(
          sharers
            .map((id) => [id, id === lastSharer ? remainder : (typed(id) ?? 0)] as const)
            .filter(([, weight]) => weight > 0),
        )
      : null;
  return { uneven, lastSharer, remainder, weights };
}

type SavedSplit = { shared_with?: string[] | null; share_weights?: unknown };

/** The choice a saved cost was made with. */
export function getSplitChoice(
  saved: SavedSplit & { amount: number },
  memberIds: readonly string[],
): SplitChoice {
  const shares = getShares(saved, memberIds);
  return {
    sharers: shares.map(({ id }) => id),
    parts: saved.share_weights
      ? Object.fromEntries(
          shares.map(({ id, part }) => [id, String(Math.round(saved.amount * part * 100) / 100)]),
        )
      : null,
  };
}

/**
 * What to save, or null when the amounts do not add up. Everyone is the same as
 * nobody chosen, also for whoever joins later. Only what is set or has been, so
 * it works before the database knows about it.
 */
export function getSplitFields(
  choice: SplitChoice,
  amount: number,
  userId: string | undefined,
  memberIds: readonly string[],
  before?: SavedSplit | null,
): { shared_with?: string[] | null; share_weights?: Record<string, number> | null } | null {
  const { uneven, weights } = getSplit(choice, amount, userId);
  if (uneven) return weights && { shared_with: Object.keys(weights), share_weights: weights };
  const byAll = memberIds.every((id) => choice.sharers.includes(id));
  return {
    ...(before?.share_weights ? { share_weights: null } : null),
    ...(!byAll ? { shared_with: [...choice.sharers] } : before?.shared_with ? { shared_with: null } : null),
  };
}
