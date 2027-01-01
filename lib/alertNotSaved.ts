import { translate } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { isConnectionError } from "@/lib/outbox";
import { Alert } from "react-native";

/** Something that needs internet did not work. Without internet, that is the reason given. */
export function alertFailed(title: string, message?: string, error?: unknown) {
  if (isOffline() || isConnectionError(error)) {
    Alert.alert(translate("offline.needsInternet"), translate("care.needsInternet"));
  } else {
    Alert.alert(title, message ?? translate("common.tryAgain"));
  }
}

/** Something that can't wait for internet was not saved. Says so, and why. */
export const alertNotSaved = (error?: unknown) =>
  alertFailed(translate("common.saveFailed"), undefined, error);
