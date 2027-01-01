"use client";

/**
 * Remembers where a visitor was on one history entry of this tab. The browser
 * keeps an entry's key across a refresh and Back/Forward but gives every new
 * visit a fresh one, so clicking a concert still opens it from the start.
 */
const STORAGE_KEY = "tiny-office:places";
const MAX_PLACES = 20;

type Places = [key: string, value: unknown][];

function currentEntryKey(): string | null {
  const { navigation } = window as Window & { navigation?: { currentEntry?: { key?: string } | null } };
  const key = navigation?.currentEntry?.key;
  if (key) return key;
  // Older browsers: the address stands in for the entry, but only for a refresh.
  return isReloadedDocument() ? `url:${window.location.pathname}${window.location.search}` : null;
}

/** True until the visitor moves on from the page they refreshed. */
export function isReloadedDocument() {
  const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return entry?.type === "reload" && entry.name.split("#")[0] === window.location.href.split("#")[0];
}

function readPlaces(): Places {
  try {
    const places: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(places) ? places.filter((place): place is Places[number] => Array.isArray(place) && typeof place[0] === "string") : [];
  } catch {
    return [];
  }
}

export type PagePlace = { read: () => unknown; save: (value: unknown) => void };

/** Call once the page is showing: the entry is fixed here, so a save made while leaving still lands on the right one. */
export function openPagePlace(name: string): PagePlace {
  const entryKey = currentEntryKey();
  const readKey = entryKey && `${name}:${entryKey}`;
  const saveKey = readKey ?? `${name}:url:${window.location.pathname}${window.location.search}`;
  return {
    read: () => readKey ? readPlaces().find(([key]) => key === readKey)?.[1] : undefined,
    save: (value) => {
      try {
        const places = [[saveKey, value] as Places[number], ...readPlaces().filter(([key]) => key !== saveKey)];
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(places.slice(0, MAX_PLACES)));
      } catch {
        // Private browsing and storage quotas: remembering a place is only a convenience.
      }
    },
  };
}
