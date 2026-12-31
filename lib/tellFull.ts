import { router } from "expo-router";
import { Alert } from "react-native";
import type { FullReason } from "./guardianLimit";
import { translate } from "./i18n";

/** To a parent who invites. They can get Pro, so that is where it leads. */
export function tellInviterFull(
  reason: FullReason,
  /** Where a sheet has to be closed first. */
  openPaywall = () => router.push("/paywall"),
) {
  if (reason === "child_full") {
    Alert.alert(translate("invite.fullTitle"), translate("invite.full"), [
      { text: translate("tip.done") },
    ]);
    return;
  }
  Alert.alert(translate("invite.proTitle"), translate("invite.pro"), [
    { text: translate("chat.notNow"), style: "cancel" },
    { text: translate("invite.seePro"), onPress: openPaywall },
  ]);
}

/** To whoever wants to join. Buying Pro themselves would not help. */
export const tellInvitedFull = (reason: FullReason, onClose?: () => void) =>
  Alert.alert(
    translate(reason === "child_full" ? "invite.fullTitle" : "invite.askedProTitle"),
    translate(reason === "child_full" ? "invite.full" : "invite.askedPro"),
    [{ text: translate("tip.done"), onPress: onClose }],
  );
