import { onlineManager } from "@tanstack/react-query";
import * as Network from "expo-network";
import { useSyncExternalStore } from "react";

/**
 * Whether the phone has a connection. React Query waits while there is none
 * and catches up by itself once it is back.
 */
const apply = (state: Network.NetworkState) => onlineManager.setOnline(state.isConnected !== false);

const START_LIMIT_MS = 1000;

/** Settles once the first answer is in, so a start without internet is known as one. */
export const networkReady: Promise<void> = Promise.race([
  Network.getNetworkStateAsync()
    .then(apply)
    .catch(() => undefined),
  new Promise<void>((resolve) => setTimeout(resolve, START_LIMIT_MS)),
]);

try {
  Network.addNetworkStateListener(apply);
} catch {
  // Not available here (e.g. server rendering): assume there is a connection.
}

export const isOffline = () => !onlineManager.isOnline();

const subscribe = (listener: () => void) => onlineManager.subscribe(listener);

export function useIsOffline(): boolean {
  return useSyncExternalStore(subscribe, isOffline, () => false);
}
