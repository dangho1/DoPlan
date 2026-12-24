import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getChildPart, getPaymentStatus, type Balance, type Debt } from "@/lib/settleUp";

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

type ChildDebts = {
  childId: string;
  currency: string;
  debts: readonly Debt[];
  payments: readonly (Parameters<typeof getPaymentStatus>[0] &
    Parameters<typeof getChildPart>[0] & { from_user_id: string })[];
};

export type FamilyDebt = {
  from: Balance;
  to: Balance;
  currency: string;
  amount: number;
  /** Paid according to one of them, but not confirmed by the other. */
  waiting: number;
  /** What it is made of. Below zero when it goes the other way for that child. */
  parts: { childId: string; amount: number }[];
};

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * What two people owe each other for all children together. It is only ever between
 * two who owe each other for a child, so it is always the sum of the children's pages.
 */
export function getFamilyDebts(
  children: readonly ChildDebts[],
  userId: string | undefined,
): FamilyDebt[] {
  const pairs = new Map<string, FamilyDebt>();
  for (const { childId, currency, debts } of children) {
    for (const { from, to, amount } of debts) {
      const key = [currency, ...[from.userId, to.userId].sort()].join("|");
      const pair = pairs.get(key) ?? { from, to, currency, amount: 0, waiting: 0, parts: [] };
      const signed = pair.from.userId === from.userId ? amount : -amount;
      pair.amount += signed;
      pair.parts.push({ childId, amount: signed });
      pairs.set(key, pair);
    }
  }

  const isMine = ({ from, to }: FamilyDebt) => from.userId === userId || to.userId === userId;
  return [...pairs.values()]
    .map((pair) => {
      const turned = pair.amount < 0;
      const from = turned ? pair.to : pair.from;
      const to = turned ? pair.from : pair.to;
      const waiting = children
        .filter(({ currency }) => currency === pair.currency)
        .flatMap(({ payments }) => payments)
        .filter(
          (payment) =>
            payment.from_user_id === from.userId &&
            payment.to_user_id === to.userId &&
            getPaymentStatus(payment) === "pending",
        )
        .reduce((sum, payment) => sum + getChildPart(payment), 0);
      return {
        ...pair,
        from,
        to,
        amount: round(Math.abs(pair.amount)),
        waiting: round(waiting),
        parts: pair.parts.map((part) => ({ ...part, amount: turned ? -part.amount : part.amount })),
      };
    })
    .sort((a, b) => Number(isMine(b)) - Number(isMine(a)) || b.amount - a.amount);
}
