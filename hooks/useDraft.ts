import { useState, useSyncExternalStore } from "react";

/**
 * The text being written in a chat. Kept outside the page, so that a letter
 * only draws the text field again and not every message above it.
 */
export type Draft = {
  get: () => string;
  set: (text: string) => void;
  subscribe: (listener: () => void) => () => void;
};

function createDraft(): Draft {
  let text = "";
  const listeners = new Set<() => void>();
  return {
    get: () => text,
    set: (next) => {
      if (next === text) return;
      text = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const useDraft = () => useState(createDraft)[0];

export const useDraftText = (draft: Draft) =>
  useSyncExternalStore(draft.subscribe, draft.get, draft.get);

/** Changes only when the first letter is written or the last one removed. */
export function useHasDraft(draft: Draft) {
  const hasText = () => draft.get().trim().length > 0;
  return useSyncExternalStore(draft.subscribe, hasText, hasText);
}
