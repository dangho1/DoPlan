import { translate } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { isConnectionError } from "@/lib/outbox";
import { Alert } from "react-native";

/** Something that can't wait for internet was not saved. Says so, and why. */
export function alertNotSaved(error?: unknown) {
  if (isOffline() || isConnectionError(error)) {
    Alert.alert(translate("offline.needsInternet"), translate("care.needsInternet"));
  } else {
    Alert.alert(translate("common.saveFailed"), translate("common.tryAgain"));
  }
}
