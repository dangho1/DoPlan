import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { codeFromLink } from "./inviteCode";
import { setLinkedCode } from "./linkedCode";

/**
 * An invite link does not survive the way through the App Store, so the web page
 * it leads to copies it on the way there. The app only looks whether there is a
 * link to paste, which iOS allows without asking. Reading it is left to Apple's
 * own paste button: iOS refuses the app itself, without a word, once the copy
 * is some minutes old, and a download can take that long.
 */
export const useHasCopiedLink = () => {
  const [hasLink, setHasLink] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios" || !Clipboard.isPasteButtonAvailable) return;
    const look = () => {
      Clipboard.hasUrlAsync()
        .then(setHasLink)
        .catch(() => {});
    };
    look();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => listener.remove();
  }, []);
  return hasLink;
};

/** Keeps the invite in a pasted link. False when it is some other link. */
export const keepPastedInvite = (text: string) => {
  const code = codeFromLink(text.trim());
  if (!code) return false;
  setLinkedCode(code);
  // It lets somebody in, so it is not left there.
  void Clipboard.setStringAsync("").catch(() => {});
  return true;
};
