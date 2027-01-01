import { translate } from "@/lib/i18n";
import { readStartedSwish, type StartedSwish, type SwishPaid } from "@/lib/startedSwish";
import { swishUrl } from "@/lib/swish";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Linking } from "react-native";

const storageKey = (userId: string) => `doplan-swish-started-${userId}`;

export const getStartedSwish = async (userId: string): Promise<StartedSwish | null> =>
  readStartedSwish(await AsyncStorage.getItem(storageKey(userId)), Date.now());

export const forgetStartedSwish = (userId: string) => AsyncStorage.removeItem(storageKey(userId));

/**
 * Opens Swish with the number, the sum and the message filled in and locked.
 *
 * Swish only sends people back by itself for companies with an agreement, and
 * never tells the app how a private payment went. So it is written down first,
 * and `useSwishReturn` asks the payer about it when they are back, also when the
 * phone has closed the app in the meantime.
 */
export async function payWithSwish(
  userId: string,
  payment: { number: string; amount: number; message: string; name: string; sum: string },
  paid: SwishPaid,
): Promise<void> {
  const started: StartedSwish = { name: payment.name, sum: payment.sum, at: Date.now(), paid };
  try {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(started));
    await Linking.openURL(swishUrl(payment));
  } catch {
    void forgetStartedSwish(userId).catch(() => undefined);
    Alert.alert(translate("expenses.swishFailed"), translate("common.tryAgain"));
  }
}
