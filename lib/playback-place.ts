import type { PlaylistTrack } from "@/lib/types";

const END_SECONDS = 5;

/** Where a listener was. Read back from browser storage, so every field is checked. */
export type ConcertPlace = { time: number; onlySongs: boolean; autoplay: boolean };

export function parseConcertPlace(value: unknown, duration: number): ConcertPlace | null {
  if (!value || typeof value !== "object") return null;
  const place = value as Partial<ConcertPlace>;
  if (typeof place.time !== "number" || !Number.isFinite(place.time) || place.time < 0) return null;
  return {
    // Someone who left at the very end wants to hear it again, not its last second.
    time: place.time >= duration - END_SECONDS ? 0 : place.time,
    onlySongs: place.onlySongs === true,
    autoplay: place.autoplay !== false,
  };
}

export type QueuePlace = { track: string; time: number; isLooping: boolean; shuffle: { order: string[]; position: number } | null };

/** Identifies a track by what it plays, so edits to the list do not move the listener. */
export function playlistTrackKey(track: Pick<PlaylistTrack, "performanceVideoId" | "songIndex">) {
  return `${track.performanceVideoId}:${track.songIndex ?? "video"}`;
}

export type RestoredQueue = { index: number; time: number; isLooping: boolean; shuffle: { order: number[]; position: number } | null };

export function restoreQueuePlace(value: unknown, tracks: readonly PlaylistTrack[]): RestoredQueue | null {
  if (!value || typeof value !== "object") return null;
  const place = value as Partial<QueuePlace>;
  const indexByKey = new Map(tracks.map((track, index) => [playlistTrackKey(track), index]));
  const index = typeof place.track === "string" ? indexByKey.get(place.track) : undefined;
  if (index === undefined || typeof place.time !== "number" || !Number.isFinite(place.time)) return null;

  const track = tracks[index];
  // Video tracks can be scrubbed back before their first song; song clips cannot.
  const earliest = track.songIndex === null ? 0 : track.clipStart;
  const time = place.time >= earliest && place.time < track.clipEnd ? place.time : track.clipStart;

  const order = place.shuffle && Array.isArray(place.shuffle.order)
    ? place.shuffle.order.map((key) => indexByKey.get(key))
    : null;
  const position = place.shuffle?.position;
  const isSameQueue = order !== null
    && order.length === tracks.length
    && new Set(order).size === tracks.length
    && order.every((entry): entry is number => entry !== undefined)
    && typeof position === "number"
    && order[position] === index;
  return {
    index,
    time,
    isLooping: place.isLooping === true,
    shuffle: isSameQueue ? { order: order as number[], position: position as number } : null,
  };
}
