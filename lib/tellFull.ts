import { Alert } from "react-native";
import { translate } from "./i18n";

/** The same box wherever somebody is stopped because the child has two parents. */
export const tellFull = (onClose?: () => void) =>
  Alert.alert(translate("invite.fullTitle"), translate("invite.full"), [
    { text: translate("tip.done"), onPress: onClose },
  ]);
