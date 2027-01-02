import { alertFailed } from "@/lib/alertNotSaved";
import { showToast } from "@/components/ui";
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useSavePaid } from "@/hooks/useSavePaid";
import { translate } from "@/lib/i18n";
import { forgetStartedSwish, getStartedSwish } from "@/lib/payWithSwish";
import { getPaymentStatus } from "@/lib/settleUp";
import type { StartedSwish } from "@/lib/startedSwish";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Alert, AppState } from "react-native";

/**
 * Asks whoever comes back from Swish if they paid. Swish does not say how a
 * payment between two people went, and coming back proves nothing, so nothing
 * is marked as paid without an answer.
 */
export function useSwishReturn(userId: string | undefined) {
  const queryClient = useQueryClient();
  const savePaid = useSavePaid(userId);

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let busy = false;

    const finish = () =>
      forgetStartedSwish(userId)
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });

    /** The receiver can have said in the meantime that the money came. */
    const isSettled = ({ paid }: StartedSwish) => {
      const known = queryClient
        .getQueriesData<ExpenseSettlement[]>({ queryKey: ["expenseSettlements"] })
        .flatMap(([, payments]) => payments ?? []);
      return (
        !paid.rest &&
        paid.paymentIds.every((id) =>
          known.some(
            (payment) =>
              payment.id === id && !["requested", "declined"].includes(getPaymentStatus(payment)),
          ),
        )
      );
    };

    const save = async ({ at, paid, sum, name }: StartedSwish) => {
      try {
        await savePaid(paid, at);
        showToast(translate("payments.paidToast", { amount: sum, name }));
      } catch {
        // The buttons are still there, so it can be said by hand.
        alertFailed(translate("expenses.recordFailed"));
      }
    };

    const comeBack = async () => {
      if (busy) return;
      busy = true;
      const started = await getStartedSwish(userId).catch(() => null);
      if (stopped) return;
      // Too soon or too late to be a payment. It must not count next time either.
      if (!started || isSettled(started)) return void finish();

      const values = { name: started.name, amount: started.sum };
      // Only forgotten with an answer, so an app that is closed before that asks again.
      Alert.alert(translate("payments.sentTitle", values), translate("payments.sentBody", values), [
        { text: translate("payments.sentNo"), style: "cancel", onPress: () => void finish() },
        {
          text: translate("payments.sentYes"),
          onPress: () => void save(started).finally(finish),
        },
      ]);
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
      subscription.remove();
    };
  }, [queryClient, savePaid, userId]);
}
