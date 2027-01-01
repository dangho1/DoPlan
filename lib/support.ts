import { SUPPORT_EMAIL } from "@/lib/appLinks";
import { translate } from "@/lib/i18n";
import * as Clipboard from "expo-clipboard";
import { Alert, Linking } from "react-native";

/** Opens an email to us. Shows the address where the phone has no mail app. */
export function contactSupport() {
  Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() =>
    Alert.alert(translate("support.title"), translate("support.body", { email: SUPPORT_EMAIL }), [
      { text: translate("paywall.close"), style: "cancel" },
      {
        text: translate("common.copy"),
        onPress: () => void Clipboard.setStringAsync(SUPPORT_EMAIL).catch(() => {}),
      },
    ]),
  );
}
