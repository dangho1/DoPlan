import { router, type Href } from "expo-router";

/**
 * One page back. A page opened from a notification or a link has nothing under
 * it, and the back button leads to `fallback` instead of doing nothing.
 */
export const goBack = (fallback: Href = "/(tabs)") =>
  router.canGoBack() ? router.back() : router.replace(fallback);
