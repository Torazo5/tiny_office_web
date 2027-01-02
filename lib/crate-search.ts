import type { Crate, CrateRecord } from "@/lib/crate";
import { scoreWords, toWords } from "@/lib/fuzzy-search";

export type SearchEntry = { index: number; record: CrateRecord; artist: string[]; songs: string[]; text: string };

/** Words are split once, because search runs on every key press. */
export function buildSearchIndex(crate: Crate): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (let index = 0; index < crate.length; index += 1) {
    const record = crate.recordAt(index);
    if (!record) continue;
    const artist = toWords(record.artist);
    const songs = toWords(record.songs.map((song) => song.title).join(" "));
    entries.push({ index, record, artist, songs, text: [...artist, ...songs].join(" ") });
  }
  return entries;
}

/** Artists first, then songs. Typing mistakes are only forgiven when nothing matches as typed. */
export function searchCrate(entries: readonly SearchEntry[], query: string): SearchEntry[] {
  const trimmed = query.trim();
  const words = toWords(trimmed);
  if (words.length === 0) {
    return trimmed ? entries.filter(({ record }) => [record.artist, ...record.songs.map((song) => song.title)].join("\n").toLowerCase().includes(trimmed.toLowerCase())) : [];
  }
  const exactId = entries.filter(({ record }) => record.videoId === trimmed);
  if (exactId.length > 0) return exactId;

  const asTyped = entries.filter(({ text }) => words.every((word) => text.includes(word)));
  return (asTyped.length > 0 ? asTyped : entries)
    .flatMap((entry) => {
      const artist = scoreWords(words, entry.artist);
      const score = artist > 0 ? artist * 2 : scoreWords(words, [...entry.artist, ...entry.songs]);
      return score > 0 ? [{ entry, score }] : [];
    })
    .sort((left, right) => right.score - left.score || left.entry.index - right.entry.index)
    .map(({ entry }) => entry);
}
