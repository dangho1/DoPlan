import type { ChildPart } from "@/lib/settleUp";

/** What to save once the payer says that the payment went through. */
export type SwishPaid =
  /** `inChat` when there is a request in a chat, to answer with a picture. */
  | { kind: "answer"; paymentId: string; inChat?: boolean }
  | {
      kind: "record";
      fromUserId: string;
      toUserId: string;
      amount: number;
      currency: string;
      parts: ChildPart[];
    };

/** A payment that was opened in Swish and not answered for yet. */
export type StartedSwish = {
  /** Who gets the money, and how much, as it is shown. */
  name: string;
  sum: string;
  /** When Swish was opened, in milliseconds. */
  at: number;
  paid: SwishPaid;
};

/** After this long nobody is asked: they have had time to say so themselves. */
const ASK_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** What the phone has kept, or null when there is nothing to ask about. */
export function readStartedSwish(stored: string | null, now: number): StartedSwish | null {
  if (!stored) return null;
  try {
    const started = JSON.parse(stored) as StartedSwish | null;
    return started?.paid && now - started.at < ASK_FOR_MS ? started : null;
  } catch {
    return null;
  }
}
