import type { PlayableConcert, PlayableSong } from "@/lib/concert-playback";
import { isAtConcertEnd } from "@/lib/playback-place";

/** One song (by its number in the concert), or a whole concert when `song` is null. */
export type QueueItem = { videoId: string; song: number | null };

export type PlaybackQueue = {
  /** What was shuffled. A single item can differ, for example a concert played again between songs. */
  kind: "songs" | "concerts";
  items: readonly QueueItem[];
  position: number;
  concerts: Readonly<Record<string, PlayableConcert>>;
  /** Where the current item picks up again after something else was played. */
  resumeAt: number | null;
  /** That place was in the talk, not in the song. The time alone cannot tell once the song times have changed. */
  isResumeInTalk?: boolean;
};

export type QueueTarget = { item: QueueItem; concert: PlayableConcert; song: PlayableSong | null; start: number; end: number };

export function isPlayableSong(song: Pick<PlayableSong, "clipStart" | "clipEnd">) {
  return song.clipEnd > song.clipStart;
}

export function firstSongStart(concert: Pick<PlayableConcert, "songs">) {
  return concert.songs.find(isPlayableSong)?.clipStart ?? 0;
}

/** What an item plays, or null when its concert or song is no longer there. */
export function queueTarget(queue: PlaybackQueue, position = queue.position): QueueTarget | null {
  const item = queue.items[position];
  const concert = item && queue.concerts[item.videoId];
  if (!concert) return null;
  if (item.song === null) return { item, concert, song: null, start: firstSongStart(concert), end: concert.duration };
  const song = concert.songs.find((candidate) => candidate.index === item.song);
  return song && isPlayableSong(song) ? { item, concert, song, start: song.clipStart, end: song.clipEnd } : null;
}

/**
 * Where an item picks up again. Song times can have changed since it was left, so
 * a place that was in the song and no longer is, or that now belongs to another
 * song, means the start of this one. So does its very end. Talk stays talk.
 */
export function resumeTime({ concert, song, start, end }: QueueTarget, time: number, isInTalk: boolean) {
  if (!song) return isAtConcertEnd(time, concert.duration) ? start : time;
  if (time >= start && time < Math.min(end, concert.duration) - 1) return time;
  const isInSong = concert.songs.some((other) => time >= other.clipStart && time < other.clipEnd);
  return isInTalk && !isInSong && !isAtConcertEnd(time, concert.duration) ? time : start;
}

/** The nearest item that can play, starting at `from` and looking one way. */
export function findPlayable(queue: PlaybackQueue, from: number, direction: 1 | -1): number | null {
  for (let position = from; position >= 0 && position < queue.items.length; position += direction) {
    if (queueTarget(queue, position)) return position;
  }
  return null;
}

export function isSameItem(a: QueueItem, b: QueueItem) {
  return a.videoId === b.videoId && a.song === b.song;
}

/** Puts an item right after the current one, so the rest of the queue follows it. */
export function insertNext(queue: PlaybackQueue, item: QueueItem): PlaybackQueue {
  const next = queue.position + 1;
  const upcoming = queue.items.slice(next).filter((candidate) => !isSameItem(candidate, item));
  return { ...queue, items: [...queue.items.slice(0, next), item, ...upcoming] };
}

/** The queue with the song at this time as its current item, or null while there is only talk. */
export function songAtTime(queue: PlaybackQueue, time: number): PlaybackQueue | null {
  const target = queueTarget(queue);
  if (!target?.song || (time >= target.start && time < target.end)) return queue;
  const song = target.concert.songs.find((candidate) => isPlayableSong(candidate) && time >= candidate.clipStart && time < candidate.clipEnd);
  if (!song) return null;
  const items = [...queue.items];
  items[queue.position] = { videoId: target.item.videoId, song: song.index };
  return { ...queue, items };
}

/** Takes over new song times. The current song stays until it has ended, even when the new list leaves it out. */
export function replaceConcert(queue: PlaybackQueue, update: PlayableConcert): PlaybackQueue {
  const current = queue.concerts[update.videoId];
  if (!current) return queue;
  const song = queueTarget(queue)?.concert === current ? queueTarget(queue)!.song : null;
  const isSongGone = song && !update.songs.some((candidate) => candidate.index === song.index && isPlayableSong(candidate));
  const concert = isSongGone ? { ...update, songs: [...update.songs.filter(({ index }) => index !== song.index), song] } : update;
  const times = ({ songs }: PlayableConcert) => JSON.stringify(songs.map(({ index, title, clipStart, clipEnd }) => [index, title, clipStart, clipEnd]));
  if (times(current) === times(concert)) return queue;
  return { ...queue, concerts: { ...queue.concerts, [concert.videoId]: concert } };
}
