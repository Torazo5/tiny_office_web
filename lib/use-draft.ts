"use client";

import { useCallback, useSyncExternalStore } from "react";

const PREFIX = "tiny-office:draft:";
const CHANGE_EVENT = "tiny-office:draft-change";
/** Keeps typing working when the browser refuses storage. */
const memory = new Map<string, string>();

function subscribe(notify: () => void) {
  window.addEventListener(CHANGE_EVENT, notify);
  return () => window.removeEventListener(CHANGE_EVENT, notify);
}

function readDraft(key: string): string | null {
  const unsaved = memory.get(key);
  if (unsaved !== undefined) return unsaved;
  try {
    return window.sessionStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function writeDraft(key: string, value: string | null) {
  memory.delete(key);
  try {
    if (value === null) window.sessionStorage.removeItem(PREFIX + key);
    else window.sessionStorage.setItem(PREFIX + key, value);
  } catch {
    if (value !== null) memory.set(key, value);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Unsent text that survives a refresh, in this tab only. Put the account id in
 * the key for anything private, so the next person on a shared computer never
 * sees it. `draft` is null when there is nothing unsent.
 */
export function useDraft(key: string) {
  const draft = useSyncExternalStore(subscribe, () => readDraft(key), () => null);
  const setDraft = useCallback((value: string | null) => writeDraft(key, value), [key]);
  return [draft, setDraft] as const;
}
