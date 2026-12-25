import { formatLocalDateKey } from "@/lib/calendar/utils";
import {
  getOpenPayments,
  getPaymentChildren,
  getPaymentStatus,
  getRest,
  type Balance,
  type ChildPart,
  type Debt,
} from "@/lib/settleUp";

export type Period = "week" | "month" | "year" | "total";

/** The first day of the week, month or year. Empty for all time. */
export function getPeriodStart(period: Period, now: Date): string {
  if (period === "total") return "";
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (period === "year") return formatLocalDateKey(new Date(year, 0, 1));
  if (period === "month") return formatLocalDateKey(new Date(year, month, 1));
  return formatLocalDateKey(new Date(year, month, day - ((now.getDay() + 6) % 7)));
}

/** One total for each currency: they cannot be added together. */
export function sumByCurrency(
  amounts: readonly { currency: string; amount: number }[],
): { currency: string; amount: number }[] {
  const sums = new Map<string, number>();
  for (const { currency, amount } of amounts) sums.set(currency, (sums.get(currency) ?? 0) + amount);
  return [...sums].map(([currency, amount]) => ({ currency, amount }));
}

type Payment = Parameters<typeof getOpenPayments>[0][number] & { id: string };

type ChildDebts<P extends Payment> = {
  childId: string;
  currency: string;
  debts: readonly Debt[];
  payments: readonly P[];
};

/** Below zero for a child when the debt for that child goes the other way. */
export type SplitDebt = Debt & { parts: ChildPart[] };

export type FamilyDebt<P extends Payment = Payment> = SplitDebt & {
  currency: string;
  /** Asked for, and not paid yet. */
  open: P[];
  /** What is left to pay or ask for when those are taken off. */
  rest: SplitDebt;
};

/** Whoever owes the most in total is the one who pays. */
function addUp(from: Balance, to: Balance, parts: ChildPart[]): SplitDebt {
  const cents = parts.reduce((sum, part) => sum + Math.round(part.amount * 100), 0);
  return cents >= 0
    ? { from, to, amount: cents / 100, parts }
    : {
        from: to,
        to: from,
        amount: -cents / 100,
        parts: parts.map((part) => ({ ...part, amount: -part.amount })),
      };
}

/**
 * What two people owe each other for all children together. It is only ever between
 * two who owe each other for a child, so it is always the sum of the children's pages.
 */
export function getFamilyDebts<P extends Payment>(
  children: readonly ChildDebts<P>[],
  userId: string | undefined,
): FamilyDebt<P>[] {
  type Pair = {
    from: Balance;
    to: Balance;
    currency: string;
    parts: ChildPart[];
    rest: ChildPart[];
    open: Map<string, P>;
  };
  const pairs = new Map<string, Pair>();
  for (const { childId, currency, debts, payments } of children) {
    for (const debt of debts) {
      const { from, to, amount } = debt;
      const key = [currency, ...[from.userId, to.userId].sort()].join("|");
      const pair: Pair =
        pairs.get(key) ?? { from, to, currency, parts: [], rest: [], open: new Map() };
      pairs.set(key, pair);
      const sign = pair.from.userId === from.userId ? 1 : -1;
      pair.parts.push({ childId, amount: sign * amount });
      const open = getOpenPayments(payments, debt, childId);
      // One for several children is there once for each of them.
      for (const payment of open) pair.open.set(payment.id, payment);
      const left = getRest(debt, open, childId).amount;
      if (left > 0) pair.rest.push({ childId, amount: sign * left });
    }
  }

  const isMine = ({ from, to }: Debt) => from.userId === userId || to.userId === userId;
  return [...pairs.values()]
    .map(({ from, to, currency, parts, rest, open }) => ({
      ...addUp(from, to, parts),
      currency,
      open: [...open.values()],
      rest: addUp(from, to, rest),
    }))
    .sort((a, b) => Number(isMine(b)) - Number(isMine(a)) || b.amount - a.amount);
}

/**
 * A request that is not about a child is nowhere among the expenses, so it is a
 * cost of its own. One that was taken back or refused is not.
 */
export const isOwnCost = (payment: Payment) =>
  getPaymentChildren(payment).length === 0 &&
  !["cancelled", "refused"].includes(getPaymentStatus(payment));

/** Requests to pay that are not already shown with a debt. */
export function getLooseRequests<P extends Payment>(
  payments: readonly P[],
  debts: readonly { open: readonly P[] }[],
): P[] {
  const shown = new Set(debts.flatMap(({ open }) => open.map(({ id }) => id)));
  return payments.filter((payment) => {
    const status = getPaymentStatus(payment);
    return (
      !shown.has(payment.id) &&
      // For a child, money that never came is part of the debt again.
      (status === "requested" || (status === "declined" && isOwnCost(payment)))
    );
  });
}
