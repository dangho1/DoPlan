import { translate } from "@/lib/i18n";
import { swishUrl } from "@/lib/swish";
import { Alert, AppState, Linking } from "react-native";

/**
 * Opens Swish with the number, the sum and the message filled in and locked.
 *
 * Swish only sends people back by itself for companies with an agreement, and
 * never tells the app how a private payment went. So the app asks as soon as
 * the payer is back.
 */
export async function payWithSwish(
  payment: { number: string; amount: number; message: string; name: string; sum: string },
  onPaid: () => void,
): Promise<void> {
  let left = false;
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "background") left = true;
    if (state !== "active" || !left) return;
    subscription.remove();
    Alert.alert(
      translate("expenses.swishDoneTitle"),
      translate("expenses.swishDoneBody", { amount: payment.sum, name: payment.name }),
      [
        { text: translate("expenses.swishNotPaid"), style: "cancel" },
        { text: translate("expenses.swishPaid"), onPress: onPaid },
      ],
    );
  });
  try {
    await Linking.openURL(swishUrl(payment));
  } catch {
    subscription.remove();
    Alert.alert(translate("expenses.swishFailed"), translate("common.tryAgain"));
  }
}
