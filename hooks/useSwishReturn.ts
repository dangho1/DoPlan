import { showToast } from "@/components/ui";
import {
  isAlreadyRecorded,
  useAnswerPayment,
  useRecordSettlement,
  type ExpenseSettlement,
} from "@/hooks/queries/useExpenses";
import { translate } from "@/lib/i18n";
import { forgetStartedSwish, getStartedSwish } from "@/lib/payWithSwish";
import type { StartedSwish } from "@/lib/startedSwish";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Alert, AppState } from "react-native";

/** As long as the message with Undo is there. Once saved, the payer cannot take it back. */
const UNDO_MS = 6000;

/**
 * Whoever comes back from Swish has paid: it is shown at once and saved without
 * a question. Swish does not say whether a payment between two people went
 * through, so it can be undone for a moment, for who changed their mind there.
 */
export function useSwishReturn(userId: string | undefined) {
  const queryClient = useQueryClient();
  const { mutateAsync: record } = useRecordSettlement();
  const { mutateAsync: answer } = useAnswerPayment();

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const reload = () => queryClient.invalidateQueries({ queryKey: ["expenseSettlements"] });

    const save = async ({ at, paid }: StartedSwish) => {
      try {
        if (paid.kind === "answer") {
          await answer({ id: paid.paymentId, answer: "paid" });
        } else if (!(await isAlreadyRecorded(paid, at))) {
          await record({ ...paid, userId });
        }
      } catch {
        // The buttons are there again, so it can be said by hand.
        void reload();
        Alert.alert(translate("expenses.recordFailed"), translate("common.tryAgain"));
      }
    };

    const showAsPaid = async (paymentId: string) => {
      // What is being loaded right now does not know about it yet.
      await queryClient.cancelQueries({ queryKey: ["expenseSettlements"] });
      queryClient.setQueriesData<ExpenseSettlement[]>(
        { queryKey: ["expenseSettlements"] },
        (payments) =>
          payments?.map((payment) =>
            payment.id === paymentId ? { ...payment, status: "pending" } : payment,
          ),
      );
    };

    const comeBack = async () => {
      if (busy) return;
      busy = true;
      const started = await getStartedSwish(userId).catch(() => null);
      if (!started || stopped) {
        // Too soon or too late to be a payment. It must not count next time either.
        if (!stopped) await forgetStartedSwish(userId).catch(() => undefined);
        busy = false;
        return;
      }
      if (started.paid.kind === "answer") await showAsPaid(started.paid.paymentId);
      const finish = () => {
        clearTimeout(timer);
        return forgetStartedSwish(userId)
          .catch(() => undefined)
          .finally(() => {
            busy = false;
          });
      };
      timer = setTimeout(() => void save(started).finally(finish), UNDO_MS);
      showToast(translate("payments.paidToast", { amount: started.sum, name: started.name }), {
        label: translate("payments.undo"),
        onPress: () => void finish().then(reload),
      });
    };

    void comeBack();
    let left = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") left = true;
      if (state !== "active" || !left) return;
      left = false;
      void comeBack();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [answer, queryClient, record, userId]);
}
