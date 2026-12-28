import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useSubscription } from "@/lib/subscription";
import { useRouter } from "expo-router";
import { Alert } from "react-native";

/** iOS cannot open a page while a sheet is still on its way down. */
const SHEET_DISMISS_MS = 600;

/** Opens the paywall, after closing the sheet this is in, if any. */
export function useOpenPaywall() {
  const router = useRouter();
  return (close?: () => void) => {
    if (!close) return router.push("/paywall");
    close();
    setTimeout(() => router.push("/paywall"), SHEET_DISMISS_MS);
  };
}

/**
 * For what only Pro can do: true when it can go ahead, and otherwise the
 * paywall opens. A sheet has to be closed first, or it would lie on top, so
 * there it asks before what was filled in is lost.
 */
export function useEnsurePro() {
  const { t } = useLanguage();
  const openPaywall = useOpenPaywall();
  const { isPro, isLoading } = useSubscription();

  return (sheet?: { title: TranslationKey; close: () => void }): boolean => {
    if (isPro) return true;
    if (isLoading) return false;
    if (!sheet) {
      openPaywall();
      return false;
    }
    Alert.alert(t(sheet.title), t("pro.leaveBody"), [
      { text: t("chat.notNow"), style: "cancel" },
      { text: t("settings.proFree"), onPress: () => openPaywall(sheet.close) },
    ]);
    return false;
  };
}
