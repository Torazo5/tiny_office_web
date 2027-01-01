import type { CatalogCard, Performance } from "@/lib/types";

export const CATALOG_BATCH_SIZE = 12;
/** The saved account preference has a database limit of 300. */
export const MAX_SAVED_CATALOG_COUNT = 300;
/** Upper bound for what one refresh may ask the server to render. */
export const MAX_RESTORED_CATALOG_COUNT = 1000;
/** Session cookie, so the server can render every card a visitor had loaded. */
export const CATALOG_COUNT_COOKIE = "tiny-office-browse-count";

export type CatalogPage = {
  performances: CatalogCard[];
  hasMore: boolean;
  nextOffset: number;
};

export function normalizeCatalogCount(value: number, max = MAX_RESTORED_CATALOG_COUNT) {
  if (!Number.isFinite(value)) return CATALOG_BATCH_SIZE;
  return Math.min(max, Math.max(CATALOG_BATCH_SIZE, Math.floor(value)));
}

/** Null means "nothing remembered", which is different from "remembered 12". */
export function parseCatalogCountCookie(value: string | undefined): number | null {
  if (!value || !/^\d{1,6}$/.test(value)) return null;
  return normalizeCatalogCount(Number(value));
}

type SortableRow = { verified: boolean; confidence: number; artist: string; videoId: string };

/**
 * Quality first, then artist. The video id makes every position unique:
 * without it, tied concerts could swap places between two Load more requests
 * and be skipped or repeated.
 */
export function compareForBrowse(left: SortableRow, right: SortableRow) {
  return Number(right.verified) - Number(left.verified)
    || right.confidence - left.confidence
    || left.artist.localeCompare(right.artist, "en")
    || (left.videoId < right.videoId ? -1 : left.videoId > right.videoId ? 1 : 0);
}

export function sortForBrowse(performances: readonly Performance[]): Performance[] {
  const row = (performance: Performance) => ({
    verified: performance.verified,
    confidence: performance.confidence.avg,
    artist: performance.artist,
    videoId: performance.videoId,
  });
  return [...performances].sort((left, right) => compareForBrowse(row(left), row(right)));
}

/** Only what a catalogue card shows; the full setlist stays on the server. */
export function toCatalogCard(performance: Performance): CatalogCard {
  return {
    videoId: performance.videoId,
    artist: performance.artist,
    sourceTitle: performance.sourceTitle,
    concertSlug: performance.concertSlug,
    date: performance.date,
    verified: performance.verified,
    songCount: performance.songs.length,
    avgRating: performance.avgRating,
    ratingCount: performance.ratingCount,
  };
}

export function sliceCatalogPage(cards: readonly CatalogCard[], offset: number, limit: number): CatalogPage {
  const start = Math.max(0, Math.floor(offset));
  const performances = cards.slice(start, start + Math.max(1, Math.floor(limit)));
  const nextOffset = start + performances.length;
  return { performances, hasMore: nextOffset < cards.length, nextOffset };
}

/** Appends later batches without repeats. Cards from `first` win, because they are the freshest. */
export function mergeCatalogCards(first: readonly CatalogCard[], later: readonly CatalogCard[]): CatalogCard[] {
  const known = new Set<string>();
  return [...first, ...later].filter((card) => {
    if (known.has(card.videoId)) return false;
    known.add(card.videoId);
    return true;
  });
}
