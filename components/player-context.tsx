"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PlayableConcert, PlaybackPreferences, PlaybackState } from "@/lib/concert-playback";
import { isReloadedDocument, openPagePlace, type PagePlace } from "@/lib/page-memory";
import { parseConcertPlace, type ConcertPlace } from "@/lib/playback-place";
import type { PlaybackSettings } from "@/lib/playback-settings";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";

type PageState = PlaybackPreferences & { time: number };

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
  const [page, setPage] = useState<PageState>({
    time: requestedStart ?? concert.songs[0]?.clipStart ?? 0,
    onlySongs: initialOnlySongMode,
    autoplay: true,
    settings: initialPlaybackSettings,
  });
  const [isOpen, setIsOpen] = useState(false);
  const isCurrent = useConcertPlayback((state) => state.concert?.videoId === videoId);
  // Read once: React may run the effect twice, and leaving the first run saves.
  const openedRef = useRef<{ place: PagePlace; saved: ConcertPlace | null } | null>(null);
  const openingRef = useRef({ concert, page, requestedStart, shouldAutoplay });

  useEffect(() => {
    const opening = openingRef.current;
    concertPlayback.hydrate();
    openedRef.current ??= (() => {
      const place = openPagePlace("concert");
      return { place, saved: parseConcertPlace(place.read(), opening.concert.duration) };
    })();
    const { place, saved } = openedRef.current;
    const start = { ...opening.page, ...saved };
    const before = concertPlayback.getState();

    if (before.isStarted && before.concert?.videoId === videoId) {
      // Already playing: carry on, unless a link just asked for one of its songs.
      if (!saved && opening.requestedStart !== null) concertPlayback.seek(opening.requestedStart);
    } else if (!before.isStarted) {
      // A refresh or Back must never start the sound by itself, even on an autoplay link.
      if (opening.shouldAutoplay && !saved && !isReloadedDocument()) concertPlayback.play(opening.concert, start.time, start);
      else concertPlayback.cue(opening.concert, start.time, start);
    }

    let latest: PageState | null = null;
    const follow = (state: PlaybackState) => {
      if (state.concert?.videoId === videoId) {
        latest = { time: state.time, onlySongs: state.onlySongs, autoplay: state.autoplay, settings: state.settings };
      } else if (latest) {
        // The bar was closed or moved on: stay at the last point, ready to play again.
        setPage(latest);
      }
    };
    follow(concertPlayback.getState());
    const save = () => {
      if (latest) place.save({ time: latest.time, onlySongs: latest.onlySongs, autoplay: latest.autoplay } satisfies ConcertPlace);
    };
    const unsubscribe = concertPlayback.subscribe(() => follow(concertPlayback.getState()));
    const intervalId = window.setInterval(save, 2000);
    window.addEventListener("pagehide", save);
    setPage(start);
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

  const onlySongs = useConcertPlayback((state) => isCurrent ? state.onlySongs : page.onlySongs);
  const autoplay = useConcertPlayback((state) => isCurrent ? state.autoplay : page.autoplay);
  const settings = useConcertPlayback((state) => isCurrent ? state.settings : page.settings);
  const activeSongIndex = useConcertPlayback((state) => songIndexAt(concert, isCurrent ? state.time : page.time));
  const preferences = useMemo(() => ({ onlySongs, autoplay, settings }), [autoplay, onlySongs, settings]);

  const setPreferences = useCallback((change: Partial<PlaybackPreferences>) => {
    if (isCurrent) concertPlayback.setPreferences(change);
    else setPage((current) => ({ ...current, ...change }));
  }, [isCurrent]);
  const setOnlySongMode = useCallback((enabled: boolean) => setPreferences({ onlySongs: enabled }), [setPreferences]);

  const seek = useCallback((seconds: number, isFinal = true) => {
    if (isCurrent) concertPlayback.seek(seconds, isFinal);
    else setPage((current) => ({ ...current, time: Math.min(Math.max(0, seconds), concert.duration) }));
  }, [concert, isCurrent]);

  const togglePlay = useCallback(() => {
    if (isCurrent) concertPlayback.toggle();
    else concertPlayback.play(concert, page.time, preferences);
  }, [concert, isCurrent, page.time, preferences]);

  /** Picking a song is a clear request to hear it, even if another concert is playing. */
  const setStartAt = useCallback((seconds: number) => {
    if (isCurrent) concertPlayback.seek(seconds);
    else concertPlayback.play(concert, seconds, preferences);
  }, [concert, isCurrent, preferences]);

  const player = useMemo(
    () => ({ concert, isCurrent, isOpen, startTime: page.time, preferences, setPreferences, setOnlySongMode, seek, togglePlay, isSignedIn }),
    [concert, isCurrent, isOpen, isSignedIn, page.time, preferences, seek, setOnlySongMode, setPreferences, togglePlay],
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
