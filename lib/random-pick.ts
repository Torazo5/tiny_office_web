import type { PlayableConcert } from "@/lib/concert-playback";
import { isPlayableSong, isSameItem, type PlaybackQueue, type QueueItem } from "@/lib/playback-queue";

const MIN_SONG_SECONDS = 60;

/** Everything random pick may choose. Very short clips are left out: their times are not reliable. */
export function randomPickItems(concerts: readonly PlayableConcert[], kind: PlaybackQueue["kind"]): QueueItem[] {
  if (kind === "concerts") return concerts.filter(({ duration }) => duration > 0).map(({ videoId }) => ({ videoId, song: null }));
  return concerts.flatMap(({ videoId, songs }) => songs
    .filter((song) => isPlayableSong(song) && song.clipEnd - song.clipStart >= MIN_SONG_SECONDS)
    .map((song) => ({ videoId, song: song.index })));
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

/** A new random order, or null when there is nothing to play. `first` is played before the rest. */
export function shuffledQueue(concerts: readonly PlayableConcert[], kind: PlaybackQueue["kind"], first?: QueueItem): PlaybackQueue | null {
  const shuffled = shuffle(randomPickItems(concerts, kind));
  const items = first ? [first, ...shuffled.filter((item) => !isSameItem(item, first))] : shuffled;
  if (items.length === 0) return null;
  return { kind, items, position: 0, resumeAt: null, concerts: Object.fromEntries(concerts.map((concert) => [concert.videoId, concert])) };
}
