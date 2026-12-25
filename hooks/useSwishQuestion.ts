import { showToast } from "@/components/ui";
import {
  isAlreadyRecorded,
  useAnswerPayment,
  useRecordSettlement,
} from "@/hooks/queries/useExpenses";
import { translate } from "@/lib/i18n";
import { forgetStartedSwish, getStartedSwish } from "@/lib/payWithSwish";
import { sendPaymentProof } from "@/lib/sendPaymentProof";
import type { StartedSwish } from "@/lib/startedSwish";
import { useEffect } from "react";
import { Alert, AppState } from "react-native";

/**
 * Asks whether a payment opened in Swish went through: when the payer comes
 * back, or at the next start if the app was closed. It is kept until there is
 * an answer that has been saved, so nobody pays the same thing twice.
 */
export function useSwishQuestion(userId: string | undefined) {
  const { mutateAsync: record } = useRecordSettlement();
  const { mutateAsync: answer } = useAnswerPayment();

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    /** One question at a time, and none while the answer is being saved. */
    let busy = false;

    const save = async ({ name, at, paid }: StartedSwish, withPicture = false) => {
      try {
        if (paid.kind === "answer") {
          await answer({ id: paid.paymentId, answer: "paid" });
        } else if (!(await isAlreadyRecorded(paid, at))) {
          await record({ ...paid, userId });
          showToast(translate("payments.asked", { name }));
        }
        await forgetStartedSwish(userId);
      } catch {
        // Still kept, so it is asked again.
        Alert.alert(translate("expenses.recordFailed"), translate("common.tryAgain"));
        return;
      }
      if (!withPicture || paid.kind !== "answer") return;
      try {
        if (await sendPaymentProof(userId, paid.paymentId)) showToast(translate("payments.proofSent"));
      } catch {
        // The payment is saved, and the request in the chat still offers it.
        Alert.alert(translate("payments.proofFailed"), translate("common.tryAgain"));
      }
    };

    const ask = async () => {
      if (busy) return;
      busy = true;
      const started = await getStartedSwish(userId).catch(() => null);
      if (!started || stopped) {
        busy = false;
        return;
      }
      const done = () => {
        busy = false;
      };
      Alert.alert(
        translate("expenses.swishDoneTitle"),
        translate("expenses.swishDoneBody", { amount: started.sum, name: started.name }),
        [
          ...(started.paid.kind === "answer" && started.paid.inChat
            ? [
                {
                  text: translate("expenses.swishPaidPicture"),
                  onPress: () => void save(started, true).finally(done),
                },
                {
                  text: translate("expenses.swishPaidOnly"),
                  onPress: () => void save(started).finally(done),
                },
              ]
            : [
                {
                  text: translate("expenses.swishPaid"),
                  onPress: () => void save(started).finally(done),
                },
              ]),
          {
            text: translate("expenses.swishNotPaid"),
            style: "cancel",
            onPress: () => void forgetStartedSwish(userId).catch(() => undefined).finally(done),
          },
        ],
      );
    };

    void ask();
    let left = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") left = true;
      if (state !== "active" || !left) return;
      left = false;
      void ask();
    });
    return () => {
      stopped = true;
      subscription.remove();
    };
  }, [answer, record, userId]);
}
