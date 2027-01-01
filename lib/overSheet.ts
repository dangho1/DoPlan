import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

/**
 * A page on top of an open sheet. iOS puts a page of the app under the sheet, so
 * the sheet itself has to show it. What is filled in there is kept that way.
 */
type Shown = { host: object; node: ReactNode; isOpen: boolean };

const hosts: object[] = [];
let shown: Shown | null = null;
const listeners = new Set<() => void>();

const show = (next: Shown | null) => {
  shown = next;
  listeners.forEach((listener) => listener());
};

/** False when no sheet is open. */
export function showOverSheet(node: ReactNode): boolean {
  const host = hosts.at(-1);
  if (!host) return false;
  show({ host, node, isOpen: true });
  return true;
}

/** It stays drawn while it slides away. */
export const closeOverSheet = () => {
  if (shown) show({ ...shown, isOpen: false });
};

/** For the sheet: what it has to show on top of itself. */
export function useOverSheet(visible: boolean): Shown | null {
  const host = useRef({}).current;
  useEffect(() => {
    if (!visible) return;
    hosts.push(host);
    return () => {
      hosts.splice(hosts.indexOf(host), 1);
      if (shown?.host === host) show(null);
    };
  }, [visible, host]);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (shown?.host === host ? shown : null),
    () => null,
  );
}
