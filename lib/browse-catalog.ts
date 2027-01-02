import type { Performance } from "@/lib/types";

type SortableRow = { verified: boolean; confidence: number; artist: string; videoId: string };

/**
 * Quality first, then artist. The video id makes every position unique:
 * without it, tied concerts could swap places whenever the catalog is read.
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
