import { getPaymentStatus } from "@/lib/settleUp";

type Payment = Parameters<typeof getPaymentStatus>[0];

/**
 * Who has paid and who has not. Whoever says so counts as having paid; whether
 * the money has come is shown next to them until the receiver has answered.
 */
export function splitByPaid<T extends Payment>(payments: readonly T[]): { paid: T[]; unpaid: T[] } {
  const hasPaid = (payment: T) => ["pending", "confirmed"].includes(getPaymentStatus(payment));
  return {
    paid: payments.filter(hasPaid),
    unpaid: payments.filter((payment) => !hasPaid(payment)),
  };
}

type ChatMessage = {
  sender_id: string;
  reply_to_id?: string | null;
  attachment_type?: string | null;
  deleted_at?: string | null;
};

/** The picture someone answered a request with in the chat: the latest one, if there are several. */
export const findPaymentProof = <T extends ChatMessage>(
  messages: readonly T[],
  requestMessageId: string,
  payerId: string,
): T | null =>
  messages.findLast(
    (message) =>
      message.reply_to_id === requestMessageId &&
      message.sender_id === payerId &&
      !message.deleted_at &&
      !!message.attachment_type?.startsWith("image/"),
  ) ?? null;
