import { useConnectPhoneCalendar } from "@/hooks/queries/usePhoneCalendar";
import { useLanguage } from "@/lib/i18n";
import { Alert, Linking } from "react-native";

/** Turns the phone's calendar on, and says what to do when the phone said no. */
export function useAskForPhoneCalendar(userId: string | undefined) {
  const { t } = useLanguage();
  const connect = useConnectPhoneCalendar(userId);

  const ask = (onConnected?: () => void) =>
    connect.mutate(undefined, {
      onSuccess: (granted) => {
        if (granted) {
          onConnected?.();
          return;
        }
        Alert.alert(t("phoneCalendar.denied"), t("phoneCalendar.deniedBody"), [
          { text: t("chat.notNow"), style: "cancel" },
          { text: t("chat.openSettings"), onPress: () => void Linking.openSettings() },
        ]);
      },
      onError: () => Alert.alert(t("phoneCalendar.failed"), t("common.tryAgain")),
    });

  return { ask, isPending: connect.isPending };
}
