"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { playingTarget, type PlayableConcert, type PlaybackPreferences, type PlaybackState } from "@/lib/concert-playback";
import { isReloadedDocument, openPagePlace, type PagePlace } from "@/lib/page-memory";
import { parseConcertPlace, type ConcertPlace } from "@/lib/playback-place";
import { firstSongStart } from "@/lib/playback-queue";
import type { PlaybackSettings } from "@/lib/playback-settings";
import { concertPlayback, useConcertPlayback, useDefaultSettings } from "@/lib/site-playback";

/**
 * One concert page's view of the site player. While this concert is the one in
 * the player, the page shows and controls it. While another concert is playing,
 * the page keeps its own starting point and leaves the player alone until the
 * visitor plays something here.
 */
const PlayerContext = createContext<{
  concert: PlayableConcert;
  /** This concert is the one in the site player. */
  isCurrent: boolean;
  /** False until the page knows whether another concert is already playing. */
  isOpen: boolean;
  startTime: number;
  preferences: PlaybackPreferences;
  setPreferences: (change: Partial<PlaybackPreferences>) => void;
  setOnlySongMode: (enabled: boolean) => void;
  seek: (seconds: number, isFinal?: boolean) => void;
  togglePlay: () => void;
  isSignedIn: boolean;
} | null>(null);

/**
 * Song rows only need the active clip and a way to play one. Keeping this
 * separate means the full song list does not re-render while a video is playing.
 */
const SongActivityContext = createContext<{
  activeSongIndex: number | null;
  setStartAt: (seconds: number) => void;
} | null>(null);

function songIndexAt(concert: PlayableConcert, time: number) {
  return concert.songs.find(
    (song) => time >= song.clipStart && time < Math.max(song.clipEnd, song.clipStart + 0.5),
  )?.index ?? null;
}

export function PlayerProvider({
  concert,
  requestedStart,
  shouldAutoplay = false,
  initialPlaybackSettings,
  initialOnlySongMode = false,
  isSignedIn,
  children,
}: {
  concert: PlayableConcert;
  /** Start of the song the link asked for, if any. */
  requestedStart: number | null;
  shouldAutoplay?: boolean;
  initialPlaybackSettings: PlaybackSettings;
  initialOnlySongMode?: boolean;
  isSignedIn: boolean;
  children: React.ReactNode;
}) {
  const { videoId } = concert;
  const [startTime, setStartTime] = useState(requestedStart ?? firstSongStart(concert));
  useDefaultSettings(initialPlaybackSettings);
  const [isOpen, setIsOpen] = useState(false);
  const isCurrent = useConcertPlayback((state) => state.concert?.videoId === videoId);
  // Read once: React may run the effect twice, and leaving the first run saves.
  const openedRef = useRef<{ place: PagePlace; saved: ConcertPlace | null } | null>(null);
  const openingRef = useRef({ concert, startTime, requestedStart, shouldAutoplay, initialOnlySongMode });

  useEffect(() => {
    const opening = openingRef.current;
    concertPlayback.hydrate();
    openedRef.current ??= (() => {
      const place = openPagePlace("concert");
      return { place, saved: parseConcertPlace(place.read(), opening.concert.duration) };
    })();
    const { place, saved } = openedRef.current;
    const time = saved?.time ?? opening.startTime;
    if (opening.initialOnlySongMode && !saved && !isReloadedDocument()) concertPlayback.setPreferences({ onlySongs: true });
    const before = concertPlayback.getState();

    if (before.isStarted && before.concert?.videoId === videoId) {
      // Already playing: carry on, unless a link just asked for one of its songs.
      if (!saved && opening.requestedStart !== null) concertPlayback.pickSong(opening.requestedStart);
    } else if (!before.isStarted) {
      // A refresh or Back must never start the sound by itself, even on an autoplay link.
      if (opening.shouldAutoplay && !saved && !isReloadedDocument()) concertPlayback.play(opening.concert, time);
      else concertPlayback.cue(opening.concert, time);
    }

    let latest: number | null = null;
    const follow = (state: PlaybackState) => {
      if (state.concert?.videoId === videoId) {
        latest = state.time;
      } else if (latest !== null) {
        // The bar was closed or moved on: stay at the last point, ready to play again.
        setStartTime(latest);
      }
    };
    follow(concertPlayback.getState());
    const save = () => {
      if (latest !== null) place.save({ time: latest } satisfies ConcertPlace);
    };
    const unsubscribe = concertPlayback.subscribe(() => follow(concertPlayback.getState()));
    const intervalId = window.setInterval(save, 2000);
    window.addEventListener("pagehide", save);
    setStartTime(time);
    setIsOpen(true);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("pagehide", save);
      unsubscribe();
      save();
      concertPlayback.leave(videoId);
    };
  }, [videoId]);

  // A listening preset or an approved edit can change the songs while they play.
  useEffect(() => {
    if (isOpen) concertPlayback.updateConcert(concert);
  }, [concert, isOpen]);

  const onlySongs = useConcertPlayback((state) => state.onlySongs);
  const autoplay = useConcertPlayback((state) => state.autoplay);
  const settings = useConcertPlayback((state) => state.settings);
  const activeSongIndex = useConcertPlayback((state) => {
    const queuedSong = isCurrent && playingTarget(state)?.song;
    // The queue knows its song. This page can already have newer times for it.
    if (queuedSong) return state.isBetweenSongs ? null : queuedSong.index;
    return songIndexAt(concert, isCurrent ? state.time : startTime);
  });
  const preferences = useMemo(() => ({ onlySongs, autoplay, settings }), [autoplay, onlySongs, settings]);

  const setPreferences = useCallback((change: Partial<PlaybackPreferences>) => concertPlayback.setPreferences(change), []);
  const setOnlySongMode = useCallback((enabled: boolean) => setPreferences({ onlySongs: enabled }), [setPreferences]);

  const seek = useCallback((seconds: number, isFinal = true) => {
    if (isCurrent) concertPlayback.seek(seconds, isFinal);
    else setStartTime(Math.min(Math.max(0, seconds), concert.duration));
  }, [concert, isCurrent]);

  const togglePlay = useCallback(() => {
    if (isCurrent) concertPlayback.toggle();
    else concertPlayback.play(concert, startTime);
  }, [concert, isCurrent, startTime]);

  /** Picking a song is a clear request to hear it, even if another concert is playing. */
  const setStartAt = useCallback((seconds: number) => {
    if (isCurrent) concertPlayback.pickSong(seconds);
    else concertPlayback.play(concert, seconds);
  }, [concert, isCurrent]);

  const player = useMemo(
    () => ({ concert, isCurrent, isOpen, startTime, preferences, setPreferences, setOnlySongMode, seek, togglePlay, isSignedIn }),
    [concert, isCurrent, isOpen, isSignedIn, startTime, preferences, seek, setOnlySongMode, setPreferences, togglePlay],
  );
  const songActivity = useMemo(() => ({ activeSongIndex, setStartAt }), [activeSongIndex, setStartAt]);

  return (
    <PlayerContext.Provider value={player}>
      <SongActivityContext.Provider value={songActivity}>
        {children}
      </SongActivityContext.Provider>
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within a PlayerProvider");
  return ctx;
}

export function useSongActivity() {
  const ctx = useContext(SongActivityContext);
  if (!ctx) throw new Error("useSongActivity must be used within a PlayerProvider");
  return ctx;
}
