import { useState } from "react";

/**
 * For a `RefreshControl`: shows the spinner only when someone pulled the page
 * down. The app also fetches on its own, and the spinner would then push the
 * page down under the reader's finger.
 */
export function usePullToRefresh(fetching: boolean, refetch: () => unknown) {
  const [pulled, setPulled] = useState(false);

  return {
    // Offline nothing is being fetched, and the spinner must not stay.
    refreshing: pulled && fetching,
    onRefresh: () => {
      setPulled(true);
      void Promise.resolve(refetch()).finally(() => setPulled(false));
    },
  };
}
