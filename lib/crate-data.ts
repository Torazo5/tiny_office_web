import "server-only";

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import genres from "@/data/genres.json";
import { sortForBrowse } from "@/lib/browse-catalog";
import { Crate, GENRES, NEW_ARRIVALS, packRecord, unpackRecord, type CrateRow } from "@/lib/crate";
import { getPerformances, PUBLIC_CATALOG_CACHE_TAG, PUBLIC_ENGAGEMENT_CACHE_TAG } from "@/lib/data";

type GenreEntry = { artist: string; genre: string; unsure?: boolean; focus?: number };
const GENRE_BY_VIDEO = genres as Record<string, GenreEntry | undefined>;
/** In the cache key, so an edit to the genres shows at once and not when the old rows expire. */
const GENRES_VERSION = createHash("sha256").update(JSON.stringify(genres)).digest("hex").slice(0, 12);

/** Every concert in crate order, packed for the network. */
export const getCrateRows = unstable_cache(async (): Promise<CrateRow[]> => {
  return sortForBrowse(await getPerformances()).map((performance) => {
    const entry = GENRE_BY_VIDEO[performance.videoId];
    const genre = (GENRES as readonly string[]).indexOf(entry?.genre ?? "");
    return packRecord({
      videoId: performance.videoId,
      artist: performance.artist,
      genre: genre < 0 ? NEW_ARRIVALS : genre,
      focus: entry?.focus ?? 50,
      duration: performance.duration,
      rating: performance.avgRating,
      ratingCount: performance.ratingCount,
      songs: performance.songs,
    });
  });
}, ["crate-rows-v1", GENRES_VERSION], { tags: [PUBLIC_CATALOG_CACHE_TAG, PUBLIC_ENGAGEMENT_CACHE_TAG], revalidate: 300 });

export async function getCrate() {
  return Crate.from((await getCrateRows()).map(unpackRecord));
}
