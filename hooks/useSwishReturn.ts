import { alertFailed } from "@/lib/alertNotSaved";
import { showToast } from "@/components/ui";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useSavePaid } from "@/hooks/useSavePaid";
import { translate } from "@/lib/i18n";
import { forgetStartedSwish, getStartedSwish } from "@/lib/payWithSwish";
import type { StartedSwish } from "@/lib/startedSwish";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";

/** As long as the message with Undo is there. Once saved, the payer cannot take it back. */
const UNDO_MS = 6000;

/**
 * Whoever comes back from Swish has paid: it is shown at once and saved without
 * a question. Swish does not say whether a payment between two people went
 * through, so it can be undone for a moment, for who changed their mind there.
 */
export function useSwishReturn(userId: string | undefined) {
  const queryClient = useQueryClient();
  const savePaid = useSavePaid(userId);

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const reload = () => queryClient.invalidateQueries({ queryKey: ["expenseSettlements"] });

    const save = async ({ at, paid }: StartedSwish) => {
      try {
        await savePaid(paid, at);
      } catch {
        // The buttons are there again, so it can be said by hand.
        void reload();
        alertFailed(translate("expenses.recordFailed"));
      }
    };

    const showAsPaid = async (paymentIds: string[]) => {
      // What is being loaded right now does not know about it yet.
      await queryClient.cancelQueries({ queryKey: ["expenseSettlements"] });
      queryClient.setQueriesData<ExpenseSettlement[]>(
        { queryKey: ["expenseSettlements"] },
        (payments) =>
          payments?.map((payment) =>
            paymentIds.includes(payment.id) ? { ...payment, status: "pending" } : payment,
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
      await showAsPaid(started.paid.paymentIds);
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
  }, [queryClient, savePaid, userId]);
}
