import { QueryClient } from "@tanstack/react-query";

export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/**
 * In a file of its own, so that there is only ever one. Made in the root layout
 * it was made again when code was reloaded in development, and what was on the
 * screen kept listening to the old one: nothing changed whatever was pressed.
 *
 * Retry transient failures a couple of times, then show an explicit error
 * state. Queries are kept for a week so a cold start can paint cached data
 * before the network answers (DOP-113).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      staleTime: 30 * 1000,
      // As long as the copy on disk, or it would be thrown away first.
      gcTime: CACHE_MAX_AGE,
    },
    mutations: {
      // Without internet, say so at once. What can wait goes in the outbox.
      networkMode: "always",
    },
  },
});
