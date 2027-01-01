import { isOffline } from "@/lib/network";
import { NavigationContext } from "@react-navigation/native";
import { useContext, useEffect, useRef, useState } from "react";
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

  // Not by listening to the address: then every page that is open would be drawn
  // again each time somebody goes to another one. The to-do list that is swiped
  // in is no page, and has none.
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    const stop = () => {
      pull.current += 1;
      setRefreshing(false);
    };
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") stop();
    });
    const left = navigation?.addListener("blur", stop);
    return () => {
      left?.();
      app.remove();
      stop();
    };
  }, [navigation]);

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
