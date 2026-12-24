import {
  useChildParents,
  useExpenseSettlements,
  useExpenses,
} from "@/hooks/queries/useExpenses";
import { getBalances, getDebts, getOpenExpenses, withSharers } from "@/lib/settleUp";
import type { Expense } from "@/lib/types";
import { useMemo } from "react";

export type Parent = NonNullable<ReturnType<typeof useChildParents>["data"]>[number];

const NO_PARENTS: Parent[] = [];
const NO_EXPENSES: Expense[] = [];
const NO_PAYMENTS: NonNullable<ReturnType<typeof useExpenseSettlements>["data"]> = [];

export const getParentName = (parent: Parent) =>
  (
    parent.display_name ||
    `${parent.first_name} ${parent.last_name}`.trim() ||
    parent.email
  ).trim();

/** Rows saved before payers had an id fall back to an exact name match (DOP-101). */
export function findPayerId(expense: Expense, parents: readonly Parent[]): string | null {
  if (expense.payer_user_id) return expense.payer_user_id;
  const name = expense.payer?.trim().toLowerCase();
  return parents.find((parent) => getParentName(parent).toLowerCase() === name)?.user_id ?? null;
}

type Payment = (typeof NO_PAYMENTS)[number];

export function calculateChildBalances(
  parents: readonly Parent[],
  expenses: readonly Expense[],
  payments: readonly Payment[],
  childId: string | undefined,
) {
  const paidBy = expenses.map((expense) => ({
    ...withSharers(expense, parents),
    payerId: findPayerId(expense, parents),
  }));
  const balances = getBalances(
    parents.map((parent) => ({ userId: parent.user_id, name: getParentName(parent) })),
    paidBy,
    payments,
    childId,
  );
  return { balances, debts: getDebts(balances), openExpenses: getOpenExpenses(paidBy, balances) };
}

/** Who owes whom for one child. */
export function useChildBalances(childId: string | undefined) {
  const { data: parents = NO_PARENTS } = useChildParents(childId);
  const { data: expenses = NO_EXPENSES } = useExpenses(childId);
  const { data: payments = NO_PAYMENTS } = useExpenseSettlements(childId);

  return useMemo(
    () => ({
      parents,
      expenses,
      payments,
      ...calculateChildBalances(parents, expenses, payments, childId),
    }),
    [childId, expenses, parents, payments],
  );
}
