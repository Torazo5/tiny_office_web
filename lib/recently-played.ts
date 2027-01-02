import type { QueueItem } from "@/lib/playback-queue";

const STORAGE_KEY = "tiny-office:adventure:recently-played";
const STORAGE_EVENT = "tiny-office:adventure:recently-played:change";
const MAX_ENTRIES = 12;

/** Older versions of the site saved more fields; these four are in every version. */
type SavedEntry = { performanceVideoId: string; songIndex: number | null; title: string; artist: string };

export type RecentlyPlayed = QueueItem & { title: string; artist: string };

export function parseRecentlyPlayed(text: string | null): RecentlyPlayed[] {
  try {
    const entries: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(entries)) return [];
    return entries.filter((entry): entry is SavedEntry => {
      const { performanceVideoId, songIndex, title, artist } = (entry ?? {}) as Partial<SavedEntry>;
      return typeof performanceVideoId === "string" && typeof title === "string" && typeof artist === "string"
        && (songIndex === null || typeof songIndex === "number");
    }).slice(0, MAX_ENTRIES).map(({ performanceVideoId, songIndex, title, artist }) => ({ videoId: performanceVideoId, song: songIndex, title, artist }));
  } catch {
    return [];
  }
}

export function addRecentlyPlayed(text: string | null, entry: RecentlyPlayed): string {
  const others = parseRecentlyPlayed(text).filter(({ videoId, song }) => videoId !== entry.videoId || song !== entry.song);
  return JSON.stringify([entry, ...others].slice(0, MAX_ENTRIES).map(({ videoId, song, title, artist }): SavedEntry =>
    ({ performanceVideoId: videoId, songIndex: song, title, artist })));
}

export function readRecentlyPlayed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function write(text: string | null) {
  try {
    if (text === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, text);
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    // Storage can be blocked or full; the history is only a convenience.
  }
}

export function rememberPlayed(entry: RecentlyPlayed) {
  write(addRecentlyPlayed(readRecentlyPlayed(), entry));
}

export function clearRecentlyPlayed() {
  write(null);
}

export function subscribeToRecentlyPlayed(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(STORAGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(STORAGE_EVENT, listener);
  };
}
