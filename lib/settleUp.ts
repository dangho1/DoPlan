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
  // Paid to somebody who deleted their account before saying that it arrived.
  "unconfirmed",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

type AboutChildren = {
  child_id?: string | null;
  child_ids?: string[] | null;
  /** What is for each child, when it is not the same for all of them. */
  child_parts?: unknown;
};

/** The children a payment is about: none, one or several. */
export const getPaymentChildren = (payment: AboutChildren): string[] =>
  payment.child_ids?.length ? payment.child_ids : payment.child_id ? [payment.child_id] : [];

/** The part of a payment that belongs to a child. Below zero when it was taken off. */
export function getChildPart(
  payment: AboutChildren & { amount: number },
  childId?: string,
): number {
  const parts = payment.child_parts as Record<string, number> | null | undefined;
  if (parts && childId) return Number(parts[childId]) || 0;
  return payment.amount / Math.max(1, getPaymentChildren(payment).length);
}

/** Where a payment stands. "pending" is the payer's word, "confirmed" the receiver's. */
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

/** One of the two deleted their account before it was answered. Taken back by hand has a time. */
export const isLapsedPayment = (payment: { status?: string | null; answered_at: string | null }) =>
  payment.status === "cancelled" && !payment.answered_at;

/**
 * Whether it counts as paid. It does as soon as the payer has paid: the receiver
 * has nothing to confirm, but can say that the money never came. Nobody can any
 * more when the receiver's account is deleted, so then it stays paid.
 */
export const isPaid = (payment: Parameters<typeof getPaymentStatus>[0]) =>
  ["pending", "confirmed", "unconfirmed"].includes(getPaymentStatus(payment));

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
  childId?: string,
): Balance[] {
  const known = new Set(balances.map(({ userId }) => userId));
  const between = payments.filter((p) => known.has(p.from_user_id) && known.has(p.to_user_id));
  return balances.map((balance) => ({
    ...balance,
    amount: between.reduce(
      (sum, payment) =>
        sum +
        (payment.from_user_id === balance.userId ? getChildPart(payment, childId) : 0) -
        (payment.to_user_id === balance.userId ? getChildPart(payment, childId) : 0),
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

type Member = {
  user_id: string;
  birth_date?: string | null;
  /** Has the account of a child, whatever the birthday says. */
  isKid?: boolean;
};

/** The youngest who can be chosen to pay or share a cost. */
const PAYS_FROM_AGE = 13;
const ADULT_AGE = 18;

/** Dates as "2026-12-24". Someone whose birthday is unknown counts as an adult. */
function isAged(member: Member, age: number, date: string): boolean {
  const born = /^(\d{4})(-\d{2}-\d{2})$/.exec(member.birth_date ?? "");
  if (!born || Number(born[1]) === 0) return true;
  return `${Number(born[1]) + age}${born[2]}` <= date;
}

export const canPay = (member: Member, date: string) => isAged(member, PAYS_FROM_AGE, date);

/**
 * The child, when they are old enough to have paid themselves but have no account.
 * It is saved by name, so nobody's debt to them is counted.
 */
export function getChildPayer(
  child: { id: string; name: string; date_of_birth?: string | null } | undefined,
  members: readonly Member[],
  date: string,
): { id: string; name: string } | null {
  if (!child || members.some((member) => member.isKid)) return null;
  return canPay({ user_id: child.id, birth_date: child.date_of_birth }, date)
    ? { id: child.id, name: child.name.trim() }
    : null;
}

/** Whether the child paid, without an account, and has not been marked as paid back. */
export const isOwedToChild = (
  expense: { payer: string; payer_user_id: string | null; paid: boolean | null },
  child: { name: string },
) => !expense.paid && !expense.payer_user_id && expense.payer.trim() === child.name.trim();

/**
 * Who splits a cost when nobody is chosen: the adults. Goes by their age on the
 * day of the cost, so an 18th birthday does not change what is already split.
 */
export function getDefaultSharers(members: readonly Member[], date: string): string[] {
  const adults = members.filter(
    (member) => !member.isKid && isAged(member, ADULT_AGE, date),
  );
  return (adults.length > 0 ? adults : members).map((member) => member.user_id);
}

/** The expense with those who split it, when a child with an account is not one of them. */
export function withSharers<T extends { date: string; shared_with?: string[] | null; share_weights?: unknown }>(
  expense: T,
  members: readonly Member[],
): T {
  if (expense.shared_with?.length || expense.share_weights) return expense;
  const sharers = getDefaultSharers(members, expense.date);
  return sharers.length === members.length ? expense : { ...expense, shared_with: sharers };
}

/**
 * An expense as it is between a child and whoever paid. A child does not see
 * everything the others owe each other, so that is left out and not half right.
 */
export function onlyMyPart<T extends SharedExpense>(
  expense: T,
  userId: string,
  memberIds: readonly string[],
): T {
  if (expense.payerId === userId) return expense;
  const part = getShares(expense, memberIds).find(({ id }) => id === userId)?.part ?? 0;
  return { ...expense, amount: expense.amount * part, shared_with: [userId], share_weights: null };
}

/** Who splits an expense equally: those chosen, else everyone who shares the child. */
export function getSharers(
  sharedWith: readonly string[] | null | undefined,
  memberIds: readonly string[],
): readonly string[] {
  const sharers = memberIds.filter((id) => sharedWith?.includes(id));
  return sharers.length > 0 ? sharers : memberIds;
}

/**
 * The part of an expense that those who share the child stand for. Someone else in
 * a chat can have been asked for the rest, and nobody here owes that.
 */
export const getAmountInside = (expense: { amount: number; outside_amount?: number | null }): number =>
  Math.max(0, Math.round((expense.amount - (expense.outside_amount ?? 0)) * 100) / 100);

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
  childId?: string,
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
    payments.filter(isPaid),
    childId,
  );
}

/**
 * The expenses there still is something to pay for. Payments are not tied to
 * expenses, so the oldest ones count as paid first.
 */
export function getOpenExpenses(
  expenses: readonly (SharedExpense & { id: string; date: string })[],
  balances: readonly Balance[],
): Set<string> {
  const memberIds = balances.map(({ userId }) => userId);
  const newestFirst = [...expenses].sort((a, b) => b.date.localeCompare(a.date));
  const open = new Set<string>();
  for (const { userId, amount } of balances) {
    let left = amount;
    for (const expense of newestFirst) {
      if (left <= EPSILON) break;
      if (expense.payerId !== userId || isExpenseSettled(expense, userId)) continue;
      const share = getOthersShare(expense, memberIds);
      if (share <= EPSILON) continue;
      open.add(expense.id);
      left -= share;
    }
  }
  return open;
}

/** "1 250,50" as a number, or null when it is not a sum of money. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/\s/g, "").replace(",", ".");
  const value = /^\d+(\.\d*)?$/.test(clean) ? Math.round(Number(clean) * 100) / 100 : 0;
  return value > 0 ? value : null;
}

/** Whether a payment waits for this person to pay it. */
export function isPaymentToAnswer(
  payment: Parameters<typeof getPaymentStatus>[0] & { from_user_id: string },
  userId: string | undefined,
): boolean {
  return getPaymentStatus(payment) === "requested" && payment.from_user_id === userId;
}

type Transfer = AboutChildren & { amount: number; from_user_id: string; to_user_id: string };

/** How much of a debt a payment covers. The payment can go the other way, for this child. */
function getCovered(payment: Transfer, debt: Debt, childId?: string): number {
  const [from, to] = [debt.from.userId, debt.to.userId];
  const part = getChildPart(payment, childId);
  if (payment.from_user_id === from && payment.to_user_id === to) return part;
  return payment.from_user_id === to && payment.to_user_id === from ? -part : 0;
}

/** Asked for already: it must not be asked for again. */
export function getOpenPayments<
  Payment extends Parameters<typeof getPaymentStatus>[0] & Transfer,
>(payments: readonly Payment[], debt: Debt, childId?: string): Payment[] {
  return payments.filter(
    (payment) =>
      getPaymentStatus(payment) === "requested" &&
      getCovered(payment, debt, childId) > 0,
  );
}

/** What is left of a debt when the open payments have been taken off. */
export function getRest(debt: Debt, open: readonly Transfer[], childId?: string): Debt {
  const left = open.reduce(
    (sum, payment) => sum - getCovered(payment, debt, childId),
    debt.amount,
  );
  return { ...debt, amount: Math.max(0, Math.round(left * 100) / 100) };
}

/** What a debt or a payment is for each child. They add up to the whole amount. */
export type ChildPart = { childId: string; amount: number };

/** The same proportions for another sum, still adding up to the cent. */
export function scaleParts(parts: readonly ChildPart[], total: number): ChildPart[] {
  const cents = (value: number) => Math.round(value * 100);
  const sum = parts.reduce((all, { amount }) => all + amount, 0);
  if (cents(sum) === cents(total) || sum === 0) return [...parts];
  const scaled = parts.map((part) => ({ ...part, amount: cents((part.amount * total) / sum) }));
  const largest = scaled.reduce((a, b) => (b.amount > a.amount ? b : a));
  largest.amount += cents(total) - scaled.reduce((all, { amount }) => all + amount, 0);
  return scaled.map((part) => ({ ...part, amount: part.amount / 100 }));
}

/** With whoever asks, without them, or as typed. */
export type RequestSplit = "half" | "whole" | "other";

/**
 * What everyone who is asked for money pays, and what is left for whoever asks.
 * It always adds up to the cent. Null when it does not, or someone pays nothing.
 */
export function splitRequest(
  total: number | null,
  split: RequestSplit,
  people: readonly string[],
  typed: Record<string, string> = {},
): { amounts: Record<string, number>; mine: number } | null {
  if (!total || people.length === 0) return null;
  const cents = Math.round(total * 100);
  const each = Math.floor(cents / (people.length + (split === "half" ? 1 : 0)));
  // Cents that cannot be split are paid by whoever asks, or go to the first ones.
  const extra = split === "whole" ? cents - each * people.length : 0;
  const amounts = people.map((id, index) =>
    split === "other"
      ? Math.round((parseAmount(typed[id] ?? "") ?? 0) * 100)
      : each + (index < extra ? 1 : 0),
  );
  const mine = cents - amounts.reduce((sum, amount) => sum + amount, 0);
  if (mine < 0 || amounts.some((amount) => amount <= 0)) return null;
  return {
    amounts: Object.fromEntries(people.map((id, index) => [id, amounts[index] / 100])),
    mine: mine / 100,
  };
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
 * What to save, or null when the amounts do not add up. Those who split it when
 * nobody is chosen are saved as just that, also for whoever joins later. Only what is set or has been, so
 * it works before the database knows about it.
 */
export function getSplitFields(
  choice: SplitChoice,
  amount: number,
  userId: string | undefined,
  defaultSharers: readonly string[],
  before?: SavedSplit | null,
): { shared_with?: string[] | null; share_weights?: Record<string, number> | null } | null {
  const { uneven, weights } = getSplit(choice, amount, userId);
  if (uneven) return weights && { shared_with: Object.keys(weights), share_weights: weights };
  const byAll =
    choice.sharers.length === defaultSharers.length &&
    defaultSharers.every((id) => choice.sharers.includes(id));
  return {
    ...(before?.share_weights ? { share_weights: null } : null),
    ...(!byAll ? { shared_with: [...choice.sharers] } : before?.shared_with ? { shared_with: null } : null),
  };
}
