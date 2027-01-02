import type { ChildPart } from "@/lib/settleUp";

/** What to save once the payer says that it is paid. */
export type SwishPaid = {
  /** The requests it pays. */
  paymentIds: string[];
  /** What was owed besides them. */
  rest?: {
    fromUserId: string;
    toUserId: string;
    amount: number;
    currency: string;
    parts: ChildPart[];
    note?: string;
  };
};

/** A payment that was opened in Swish and not saved yet. */
export type StartedSwish = {
  /** Who gets the money, and how much, as it is shown. */
  name: string;
  sum: string;
  /** When Swish was opened, in milliseconds. */
  at: number;
  paid: SwishPaid;
};

/** Nobody has time to pay and approve with BankID faster than this. */
const SHORTEST_MS = 6 * 1000;
/** After this long nobody is asked: they have had time to say so themselves. */
const LONGEST_MS = 24 * 60 * 60 * 1000;

/**
 * What to ask the payer about, as Swish tells nobody how a payment between two
 * people went. Null when there is nothing, or they came right back.
 */
export function readStartedSwish(stored: string | null, now: number): StartedSwish | null {
  if (!stored) return null;
  try {
    const started = JSON.parse(stored) as StartedSwish | null;
    if (!Array.isArray(started?.paid?.paymentIds)) return null;
    const away = now - started.at;
    return away >= SHORTEST_MS && away < LONGEST_MS ? started : null;
  } catch {
    return null;
  }
}
