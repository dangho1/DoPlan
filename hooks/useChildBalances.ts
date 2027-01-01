import {
  useChildParents,
  useExpenseSettlements,
  useExpenses,
} from "@/hooks/queries/useExpenses";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { DebtReason } from "@/lib/familyExpenses";
import {
  getAmountInside,
  getBalances,
  getDebts,
  getOpenExpenses,
  getShares,
  onlyMyPart,
  withSharers,
  type Debt,
} from "@/lib/settleUp";
import { getSharedBalances, isSharedCosts } from "@/lib/sharedCosts";
import { fullName, shownName } from "@/lib/names";
import type { Expense } from "@/lib/types";
import { useMemo } from "react";

export type Parent = NonNullable<ReturnType<typeof useChildParents>["data"]>[number];

const NO_PARENTS: Parent[] = [];
const NO_EXPENSES: Expense[] = [];
const NO_PAYMENTS: NonNullable<ReturnType<typeof useExpenseSettlements>["data"]> = [];

export const getParentName = (parent: Parent) => parent.shownName || shownName(parent);

/** Rows saved before payers had an id fall back to an exact name match (DOP-101). */
export function findPayerId(expense: Expense, parents: readonly Parent[]): string | null {
  if (expense.payer_user_id) return expense.payer_user_id;
  const name = expense.payer?.trim().toLowerCase();
  return parents.find((parent) => fullName(parent).toLowerCase() === name)?.user_id ?? null;
}

/** The payer as they are called now, or as it was written when it is nobody here. */
export function getPayerName(expense: Expense, parents: readonly Parent[]): string {
  const payerId = findPayerId(expense, parents);
  const payer = parents.find((parent) => parent.user_id === payerId);
  return payer ? getParentName(payer) : expense.payer;
}

type Payment = (typeof NO_PAYMENTS)[number];

export function calculateChildBalances(
  parents: readonly Parent[],
  expenses: readonly Expense[],
  payments: readonly Payment[],
  childId: string | undefined,
  userId?: string,
) {
  if (childId && userId && isSharedCosts(childId)) {
    return getSharedBalances(
      userId,
      parents.map((parent) => ({ userId: parent.user_id, name: getParentName(parent) })),
      expenses.map((expense) => ({ ...expense, payerId: findPayerId(expense, parents) })),
      payments,
      childId,
    );
  }
  const kid = parents.find((parent) => parent.user_id === userId && parent.isKid);
  const memberIds = parents.map((parent) => parent.user_id);
  const paidBy = expenses.map((expense) => {
    const shared = {
      ...withSharers(expense, parents),
      amount: getAmountInside(expense),
      payerId: findPayerId(expense, parents),
    };
    return kid ? onlyMyPart(shared, kid.user_id, memberIds) : shared;
  });
  const balances = getBalances(
    parents.map((parent) => ({ userId: parent.user_id, name: getParentName(parent) })),
    paidBy,
    payments,
    childId,
  );
  const debts = getDebts(balances).filter(
    ({ from, to }) => !kid || from.userId === kid.user_id || to.userId === kid.user_id,
  );
  return { balances, debts, openExpenses: getOpenExpenses(paidBy, balances) };
}

/** The costs that whoever owes has a part in and that are not paid, newest first. */
export function getReasons(
  childId: string,
  {
    parents,
    expenses,
    openExpenses,
  }: { parents: readonly Parent[]; expenses: readonly Expense[]; openExpenses: Set<string> },
  { from, to }: Pick<Debt, "from" | "to">,
): DebtReason[] {
  const memberIds = parents.map((parent) => parent.user_id);
  return expenses
    .filter((expense) => openExpenses.has(expense.id) && findPayerId(expense, parents) === to.userId)
    .map((expense) => ({
      id: expense.id,
      childId,
      description: expense.description,
      date: expense.date,
      amount:
        getAmountInside(expense) *
        (getShares(withSharers(expense, parents), memberIds).find(({ id }) => id === from.userId)
          ?.part ?? 0),
    }))
    .filter(({ amount }) => amount >= 0.01)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Who owes whom for one child. */
export function useChildBalances(childId: string | undefined) {
  const { data: user } = useCurrentUser();
  const { data: parents = NO_PARENTS } = useChildParents(childId);
  const { data: expenses = NO_EXPENSES } = useExpenses(childId);
  const { data: payments = NO_PAYMENTS } = useExpenseSettlements(childId);

  return useMemo(
    () => ({
      parents,
      expenses,
      payments,
      ...calculateChildBalances(parents, expenses, payments, childId, user?.id),
    }),
    [childId, expenses, parents, payments, user?.id],
  );
}
