import { isOffline } from "@/lib/network";
import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

/** Shorter than this and the spinner is taken away while it still comes in. */
const SHORTEST_MS = 600;
/** What takes longer than this goes on without a spinner. */
const LONGEST_MS = 8000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * For a `RefreshControl`: the spinner shows from when someone pulled the page
 * down until it has loaded, and never because the app fetches on its own.
 *
 * iOS stops the spinner, but leaves it in sight, on a page that is left while
 * it turns. So it is taken away then, and it always ends by itself.
 */
export function usePullToRefresh(refetch: () => unknown) {
  const [refreshing, setRefreshing] = useState(false);
  /** Which pull it is, so an earlier one never ends a later one. */
  const pull = useRef(0);

  const pathname = usePathname();
  useEffect(() => {
    const stop = () => {
      pull.current += 1;
      setRefreshing(false);
    };
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") stop();
    });
    return () => {
      app.remove();
      stop();
    };
  }, [pathname]);

  const onRefresh = async () => {
    const mine = ++pull.current;
    setRefreshing(true);
    // Without internet a query waits until it is back, which can take hours.
    const loaded = Promise.resolve(refetch()).catch(() => undefined);
    await Promise.all([
      wait(SHORTEST_MS),
      isOffline() ? undefined : Promise.race([loaded, wait(LONGEST_MS)]),
    ]);
    if (pull.current === mine) setRefreshing(false);
  };

  return { refreshing, onRefresh: () => void onRefresh() };
}
