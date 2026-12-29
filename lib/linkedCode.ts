import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/**
 * The code in an invite link that was tapped, until it is answered. Kept on the
 * phone, since whoever taps it may have to create an account first.
 */
const KEY = "doplan-linked-code";
let current: string | null = null;
let isChanged = false;
const listeners = new Set<() => void>();

const show = (code: string | null) => {
  current = code;
  listeners.forEach((listener) => listener());
};

// A link that was just tapped is newer than what was kept.
void AsyncStorage.getItem(KEY)
  .then((kept) => {
    if (kept && !isChanged) show(kept);
  })
  .catch(() => {});

export const setLinkedCode = (code: string | null) => {
  isChanged = true;
  show(code);
  void (code ? AsyncStorage.setItem(KEY, code) : AsyncStorage.removeItem(KEY)).catch(() => {});
};

export const useLinkedCode = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
