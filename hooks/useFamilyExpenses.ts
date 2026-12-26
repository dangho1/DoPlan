import {
  childParentsQuery,
  expenseSettlementsQuery,
  expensesQuery,
  recurringExpensesQuery,
  useMaterialiseRecurringExpenses,
} from "@/hooks/queries/useExpenses";
import { calculateChildBalances, getReasons } from "@/hooks/useChildBalances";
import { DEFAULT_CURRENCY, isCurrencyCode } from "@/lib/currency";
import { getFamilyDebts } from "@/lib/familyExpenses";
import { getAmountInside, getShares, isOwedToChild, withSharers } from "@/lib/settleUp";
import type { Child } from "@/lib/types";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

/** All of them, or undefined until every child has answered: half a sum is wrong. */
function combine<T>(results: UseQueryResult<T>[]) {
  const loaded = results.flatMap(({ data }) => (data === undefined ? [] : [data]));
  return {
    data: loaded.length === results.length ? loaded : undefined,
    failed: results.some(({ data, isError }) => isError && data === undefined),
    refetching: results.some(({ isRefetching }) => isRefetching),
    refetch: () => Promise.all(results.map(({ refetch }) => refetch())),
  };
}

/** What every child has cost, and who owes whom for all of them together. */
export function useFamilyExpenses(
  children: Child[],
  userId: string | undefined,
  { addDue }: { addDue: boolean },
) {
  const ids = children.map(({ id }) => id);
  const expenses = useQueries({ queries: ids.map((id) => expensesQuery(id)), combine });
  const parents = useQueries({ queries: ids.map((id) => childParentsQuery(id)), combine });
  const payments = useQueries({ queries: ids.map((id) => expenseSettlementsQuery(id)), combine });
  const recurring = useQueries({ queries: ids.map((id) => recurringExpensesQuery(id)), combine });

  // The same as when each child's page is opened.
  const { mutate: materialise } = useMaterialiseRecurringExpenses();
  const materialised = useRef(false);
  const templates = recurring.data;
  useEffect(() => {
    if (!addDue || materialised.current || !templates?.some((list) => list.length > 0)) return;
    materialised.current = true;
    materialise(templates.flat());
  }, [addDue, materialise, templates]);

  const family = useMemo(() => {
    if (!expenses.data || !parents.data || !payments.data) return undefined;
    const [allExpenses, allParents, allPayments] = [expenses.data, parents.data, payments.data];
    const perChild = children.map((child, index) => ({
      childId: child.id,
      currency: isCurrencyCode(child.currency) ? child.currency : DEFAULT_CURRENCY,
      payments: allPayments[index],
      ...calculateChildBalances(
        allParents[index],
        allExpenses[index],
        allPayments[index],
        child.id,
        userId,
      ),
    }));
    return {
      debts: getFamilyDebts(perChild, userId).map((debt) => ({
        ...debt,
        reasons: debt.parts.flatMap((part) => {
          const index = children.findIndex(({ id }) => id === part.childId);
          const child = {
            parents: allParents[index],
            expenses: allExpenses[index],
            openExpenses: perChild[index].openExpenses,
          };
          return part.amount >= 0
            ? getReasons(part.childId, child, debt)
            : // For this child it goes the other way, and is taken off.
              getReasons(part.childId, child, { from: debt.to, to: debt.from }).map((reason) => ({
                ...reason,
                amount: -reason.amount,
              }));
        }),
      })),
      parents: [
        ...new Map(allParents.flat().map((parent) => [parent.user_id, parent])).values(),
      ],
      // One for several children is there once for each of them.
      payments: [
        ...new Map(allPayments.flat().map((payment) => [payment.id, payment])).values(),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      expenses: children
        .flatMap((child, index) => {
          const memberIds = allParents[index].map((parent) => parent.user_id);
          return allExpenses[index].map((expense) => {
            const mine = getShares(
              withSharers(expense, allParents[index]),
              memberIds,
            ).find(({ id }) => id === userId);
            return {
              expense,
              child,
              currency: perChild[index].currency,
              myPart: getAmountInside(expense) * (mine?.part ?? 0),
              /** Nobody owes anybody for it any more. */
              paid:
                !perChild[index].openExpenses.has(expense.id) && !isOwedToChild(expense, child),
            };
          });
        })
        .sort((a, b) => b.expense.date.localeCompare(a.expense.date)),
    };
  }, [children, expenses.data, parents.data, payments.data, userId]);

  return {
    family,
    failed: expenses.failed || parents.failed || payments.failed,
    refetching: expenses.refetching || payments.refetching,
    refetch: () => Promise.all([expenses.refetch(), parents.refetch(), payments.refetch()]),
  };
}
