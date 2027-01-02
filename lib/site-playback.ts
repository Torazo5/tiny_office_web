"use client";

import { useEffect, useSyncExternalStore } from "react";
import { recordListeningProgress } from "@/app/listening/actions";
import { trackEvent } from "@/components/analytics";
import { ConcertPlayback, INITIAL_PLAYBACK_STATE, type PlayableConcert, type PlaybackState } from "@/lib/concert-playback";
import type { PlaybackSettings } from "@/lib/playback-settings";
import { rememberPlayed } from "@/lib/recently-played";
import { loadYouTubeIframeApi, mountYouTubeFrame } from "@/lib/youtube-iframe-api";

/** The site's one concert player. It lives as long as the tab does not load a new document. */
export const concertPlayback = new ConcertPlayback({
  mountVideo: async (videoId, startSeconds, events) =>
    mountYouTubeFrame(await loadYouTubeIframeApi(), videoId, startSeconds, events),
  fetchNextConcert: async (videoId) => {
    const response = await fetch(`/api/next-concert?after=${encodeURIComponent(videoId)}`);
    return response.ok ? await response.json() as PlayableConcert : null;
  },
  recordProgress: (videoId, seconds) => void recordListeningProgress(videoId, seconds).catch(() => undefined),
  onSongStarted: (performanceVideoId, songIndex) =>
    trackEvent({ eventName: "song_play_started", source: "video_embed", performanceVideoId, songIndex }),
  onQueueItemStarted: ({ item, concert, song }) =>
    rememberPlayed({ ...item, title: song?.title ?? concert.artist, artist: concert.artist }),
  storage: () => window.sessionStorage,
});

/** Re-renders only when the selected value changes, so select the smallest thing you need. */
export function useConcertPlayback<Value>(select: (state: PlaybackState) => Value) {
  return useSyncExternalStore(
    concertPlayback.subscribe,
    () => select(concertPlayback.getState()),
    () => select(INITIAL_PLAYBACK_STATE),
  );
}

/** Uses the account's default gaps and fades, unless the listener chose others in this tab. */
export function useDefaultSettings(settings: PlaybackSettings) {
  useEffect(() => concertPlayback.offerSettings(settings), [settings]);
}

/** Keeps the video from being covered while a dialog or guide is open. */
export function useCoveredPage(isCovered: boolean) {
  useEffect(() => isCovered ? concertPlayback.coverPage() : undefined, [isCovered]);
}

/** Fetches YouTube's player script ahead of the first play, once someone starts using the page. */
export function warmUpPlayer() {
  loadYouTubeIframeApi().catch(() => undefined);
}
