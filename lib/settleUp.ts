/** What someone has laid out more (or less) than their share. */
export type Balance = { userId: string; name: string; amount: number };
export type Debt = { from: Balance; to: Balance; amount: number };

const EPSILON = 0.01;

export type PaymentStatus = "pending" | "confirmed" | "declined";

/** Only the word of whoever was to get the money makes a payment certain. */
export function getPaymentStatus(payment: {
  status?: string | null;
  created_by: string;
  to_user_id: string;
}): PaymentStatus {
  const { status } = payment;
  if (status === "pending" || status === "confirmed" || status === "declined") return status;
  // expense_payment_confirmations.sql has not been run yet.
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
  payments: readonly { from_user_id: string; to_user_id: string; amount: number }[],
): Balance[] {
  const known = new Set(balances.map(({ userId }) => userId));
  const between = payments.filter((p) => known.has(p.from_user_id) && known.has(p.to_user_id));
  return balances.map((balance) => ({
    ...balance,
    amount: between.reduce(
      (sum, payment) =>
        sum +
        (payment.from_user_id === balance.userId ? payment.amount : 0) -
        (payment.to_user_id === balance.userId ? payment.amount : 0),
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
