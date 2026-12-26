import {
  isAlreadyRecorded,
  useAnswerPayment,
  useRecordSettlement,
} from "@/hooks/queries/useExpenses";
import type { SwishPaid } from "@/lib/startedSwish";
import { useCallback } from "react";

/** Saves that everything someone was asked for, and the rest of what they owe, is paid. */
export function useSavePaid(userId: string | undefined) {
  const { mutateAsync: record } = useRecordSettlement();
  const { mutateAsync: answer } = useAnswerPayment();

  return useCallback(
    /** `since` is when Swish was opened: the same payment may have been saved after that. */
    async (paid: SwishPaid, since?: number) => {
      if (!userId) return;
      for (const id of paid.paymentIds) await answer({ id, answer: "paid" });
      if (paid.rest && !(since && (await isAlreadyRecorded(paid.rest, since)))) {
        await record({ ...paid.rest, userId });
      }
    },
    [answer, record, userId],
  );
}
