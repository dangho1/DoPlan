import {
  getBalances,
  getDebts,
  getOpenExpenses,
  getShares,
  type Balance,
  type Debt,
} from "@/lib/settleUp";

/**
 * Costs that are not about a child, such as rent and food. All of them in one
 * currency go by one id, which stands where a child's would, so that they are
 * added up, paid and asked for like everything else. The database has the same
 * in `shared_cost_id()`.
 */
const PREFIX = "00000000-0000-4000-8000-";
const PATTERN = /^00000000-0000-4000-8000-([0-9a-f]{6})000000$/;

/** The id for a currency: "SEK" is 00000000-0000-4000-8000-53454b000000. */
export const sharedCostId = (currency: string): string =>
  `${PREFIX}${[...currency].map((letter) => letter.charCodeAt(0).toString(16)).join("")}000000`;

/** The currency of an id made above, or null when it is a child's. */
export function sharedCostCurrency(id: string | null | undefined): string | null {
  const hex = PATTERN.exec(id ?? "")?.[1];
  if (!hex) return null;
  const currency = [0, 2, 4]
    .map((at) => String.fromCharCode(parseInt(hex.slice(at, at + 2), 16)))
    .join("");
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

export const isSharedCosts = (id: string | null | undefined) => sharedCostCurrency(id) !== null;

type SharedCost = Parameters<typeof getOpenExpenses>[0][number];

/**
 * Who owes whom, as it is between me and each of the others. Nobody sees all of
 * what the others share among themselves, so debts are not passed on from one
 * to another as they are for a child.
 */
export function getSharedBalances(
  userId: string,
  members: readonly { userId: string; name: string }[],
  costs: readonly SharedCost[],
  payments: Parameters<typeof getBalances>[2],
  id: string,
): { balances: Balance[]; debts: Debt[]; openExpenses: Set<string> } {
  const memberIds = members.map((member) => member.userId);
  const me = members.find((member) => member.userId === userId);
  const debts: Debt[] = [];
  const openExpenses = new Set<string>();
  const balances: Balance[] = [];
  let owedToMe = 0;
  for (const other of members) {
    if (!me || other.userId === userId) continue;
    const between = costs.flatMap((cost) => {
      const debtor =
        cost.payerId === userId ? other.userId : cost.payerId === other.userId ? userId : null;
      const part = getShares(cost, memberIds).find((share) => share.id === debtor)?.part ?? 0;
      return debtor && part > 0
        ? [{ ...cost, amount: cost.amount * part, shared_with: [debtor], share_weights: null }]
        : [];
    });
    const pair = getBalances([me, other], between, payments, id);
    debts.push(...getDebts(pair));
    for (const open of getOpenExpenses(between, pair)) openExpenses.add(open);
    owedToMe += Math.max(0, pair[0].amount);
    balances.push(pair[1]);
  }
  if (me) balances.unshift({ ...me, amount: owedToMe });
  return { balances, debts, openExpenses };
}

/** Who shares a new cost until somebody else is chosen: as last time, else those I live with. */
export function getFirstSharers(
  userId: string,
  costs: readonly { user_id: string; created_at: string | null; shared_with: string[] | null }[],
  people: readonly string[],
  livingWith: readonly string[],
): string[] {
  const last = costs
    .filter((cost) => cost.user_id === userId)
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0];
  const known = (last?.shared_with ?? [userId, ...livingWith]).filter((id) => people.includes(id));
  return known.length > 0 ? [...new Set(known)] : [userId];
}
