"use client";

import { useEffect, useRef, useState } from "react";
import { Music2, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { recordListeningProgress } from "@/app/listening/actions";
import { PlayerControls } from "@/components/player-controls";
import { PlaybackCustomizer } from "@/components/playback-customizer";
import { usePlayer } from "@/components/player-context";
import { findOnlySongModeAction } from "@/lib/only-song-mode";
import { chooseAutoplayVideoId, type AutoplayCandidate } from "@/lib/autoplay";
import {
  equalPowerFadeGain,
  fadeDurationFromCurrentTime,
  getBuiltInFadeWindow,
  specialFadeOutGain,
  type FadeWindow,
} from "@/lib/playback-fade";
import { isReloadedDocument, openPagePlace, type PagePlace } from "@/lib/page-memory";
import { parseConcertPlace, type ConcertPlace } from "@/lib/playback-place";
import { trackEvent } from "@/components/analytics";
import {
  advancePersistentYouTubePlayer,
  claimPersistentYouTubePlayer,
  isYouTubePlayer,
  loadYouTubeIframeApi,
  releasePersistentYouTubePlayer,
  type YouTubePlayer,
} from "@/lib/youtube-iframe-api";

const YOUTUBE_PLAYER_PLAYING = 1;
const YOUTUBE_PLAYER_BUFFERING = 3;
const YOUTUBE_PLAYER_ENDED = 0;
const YOUTUBE_PLAYER_UNSTARTED = -1;
const YOUTUBE_PLAYER_CUED = 5;
const AUTOPLAY_COUNTDOWN_SECONDS = 5;

function autoplayDeadline() {
  return Date.now() + AUTOPLAY_COUNTDOWN_SECONDS * 1000;
}

function autoplayHref(nextVideoId: string, onlySongs: boolean) {
  const query = new URLSearchParams({ autoplay: "1" });
  if (onlySongs) query.set("only_songs", "1");
  return `/video/${encodeURIComponent(nextVideoId)}?${query.toString()}`;
}

/**
 * A stable YouTube iframe that the IFrame Player API seeks in place. Calling
 * `seekTo` preserves YouTube's existing paused or playing state, so clicking
 * a song never replaces the player or asks the viewer to start again.
 */
export function VideoEmbed({
  videoId,
  duration,
  autoplayVideoIds,
  autoplayCandidates,
  autoplayStarts,
  shouldAutoplay,
}: {
  videoId: string;
  duration: number;
  autoplayVideoIds: string[];
  autoplayCandidates: AutoplayCandidate[];
  /** First-song start time by video id, so the next concert can start before its page loads. */
  autoplayStarts: Record<string, number>;
  shouldAutoplay: boolean;
}) {
  const {
    songs,
    startAt,
    seekRequestId,
    currentTime,
    setStartAt,
    setCurrentTime,
    onlySongMode,
    setOnlySongMode,
    autoplayEnabled,
    setAutoplayEnabled,
    playbackSettings,
    setPlaybackSettings,
    isSignedIn,
  } = usePlayer();
  const router = useRouter();
  const playerHostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const songsRef = useRef(songs);
  const videoIdRef = useRef(videoId);
  const [initialStart] = useState(() => Math.floor(startAt));
  const previousTimeRef = useRef(initialStart);
  const trackingTimeRef = useRef<number | null>(null);
  const playedSongKeysRef = useRef(new Set<string>());
  const transitionTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const isTransitioningRef = useRef(false);
  const isAutoplayNavigatingRef = useRef(false);
  const volumeRef = useRef(100);
  const transitionToSongRef = useRef<(nextStart: number, fadeWindow?: FadeWindow | null, fallbackFadeSeconds?: number) => void>(() => undefined);
  const fadeOutAndStopRef = useRef<(end: number, fadeWindow?: FadeWindow | null, fallbackFadeSeconds?: number, onStopped?: () => void) => void>(() => undefined);
  const onlySongModeRef = useRef(onlySongMode);
  const autoplayEnabledRef = useRef(autoplayEnabled);
  const shouldAutoplayRef = useRef(shouldAutoplay);
  const nextAutoplayVideoIdRef = useRef<string | null>(null);
  const playAnotherVideoRef = useRef<() => void>(() => undefined);
  const countdownTimerRef = useRef<number | null>(null);
  const autoplayStopAtRef = useRef<number | null>(null);
  const [autoplayCountdown, setAutoplayCountdown] = useState<number | null>(null);
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const [playerState, setPlayerState] = useState<number | null>(null);
  const [volume, setVolume] = useState(100);
  const safeDuration = Math.max(0, duration);
  const restoredStartRef = useRef<number | null>(null);
  const latestPlaceRef = useRef<ConcertPlace | null>(null);
  // Read once: React may run the effect twice, and leaving the first run saves.
  const openedRef = useRef<{ place: PagePlace; saved: ConcertPlace | null } | null>(null);

  useEffect(() => {
    songsRef.current = songs;
    videoIdRef.current = videoId;
  }, [songs, videoId]);

  useEffect(() => {
    onlySongModeRef.current = onlySongMode;
  }, [onlySongMode]);

  useEffect(() => {
    autoplayEnabledRef.current = autoplayEnabled;
  }, [autoplayEnabled]);

  useEffect(() => {
    const nextVideoId = chooseAutoplayVideoId(autoplayCandidates, videoId)
      ?? chooseAutoplayVideoId(autoplayVideoIds, videoId);
    nextAutoplayVideoIdRef.current = nextVideoId;
    if (nextVideoId) router.prefetch(autoplayHref(nextVideoId, onlySongMode));
  }, [autoplayCandidates, autoplayVideoIds, onlySongMode, router, videoId]);

  function getPlayer() {
    const player = playerRef.current;
    return isYouTubePlayer(player) ? player : null;
  }

  function cancelAutoplayCountdown() {
    if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = null;
    setAutoplayCountdown(null);
  }

  /** Called when a concert ends: counts down, then starts the next one. */
  function playAnotherVideo() {
    if (!autoplayEnabledRef.current || isAutoplayNavigatingRef.current || countdownTimerRef.current !== null) return;
    if (!nextAutoplayVideoIdRef.current) return;

    // Count against the clock: hidden tabs can delay or skip ticks.
    const deadline = autoplayDeadline();
    setAutoplayCountdown(AUTOPLAY_COUNTDOWN_SECONDS);
    countdownTimerRef.current = window.setInterval(() => {
      // The viewer replayed or scrubbed back, so stay on this concert.
      if (getPlayer()?.getPlayerState() === YOUTUBE_PLAYER_PLAYING) return cancelAutoplayCountdown();
      const remaining = Math.round((deadline - Date.now()) / 1000);
      if (remaining > 0) return setAutoplayCountdown(remaining);
      cancelAutoplayCountdown();
      startNextVideo();
    }, 1000);
  }

  function startNextVideo() {
    const nextVideoId = nextAutoplayVideoIdRef.current;
    if (!autoplayEnabledRef.current || !nextVideoId) return;

    advancePersistentYouTubePlayer(nextVideoId, autoplayStarts[nextVideoId] ?? 0, getPlayer()?.getVolume() ?? volumeRef.current);
    isAutoplayNavigatingRef.current = true;
    router.push(autoplayHref(nextVideoId, onlySongModeRef.current));
  }

  useEffect(() => () => {
    if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
  }, []);

  function setPlayerVolume(player: YouTubePlayer, nextVolume: number) {
    const normalizedVolume = Math.min(100, Math.max(0, Math.round(nextVolume)));
    player.setVolume(normalizedVolume);
    volumeRef.current = normalizedVolume;
    setVolume(normalizedVolume);
  }

  function seekTo(seconds: number, allowSeekAhead: boolean) {
    cancelAutoplayCountdown();
    const nextTime = Math.min(Math.max(0, seconds), safeDuration);
    getPlayer()?.seekTo(nextTime, allowSeekAhead);
    previousTimeRef.current = nextTime;
    trackingTimeRef.current = nextTime;
    setCurrentTime(nextTime);
  }

  function skipBy(seconds: number) {
    seekTo(currentTime + seconds, true);
  }

  function clearTransition() {
    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    if (fadeTimerRef.current !== null) window.clearInterval(fadeTimerRef.current);
    transitionTimerRef.current = null;
    fadeTimerRef.current = null;
    isTransitioningRef.current = false;
  }

  function fade(player: YouTubePlayer, from: number, to: number, seconds: number, onComplete: () => void, equalPower = false) {
    if (seconds <= 0) {
      player.setVolume(to);
      onComplete();
      return;
    }
    const startedAt = performance.now();
    const tick = () => {
      const activePlayer = getPlayer();
      if (!activePlayer) return clearTransition();
      const progress = Math.min(1, (performance.now() - startedAt) / (seconds * 1000));
      const nextVolume = to === 0
        ? from * (equalPower
          ? equalPowerFadeGain(progress)
          : specialFadeOutGain(progress, seconds))
        : from + (to - from) * progress;
      activePlayer.setVolume(Math.round(nextVolume));
      if (progress >= 1) {
        if (fadeTimerRef.current !== null) window.clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
        onComplete();
      }
    };
    tick();
    fadeTimerRef.current = window.setInterval(tick, 50);
  }

  function transitionToSong(nextStart: number, fadeWindow: FadeWindow | null = null, fallbackFadeSeconds = playbackSettings.fadeOutSeconds) {
    const player = getPlayer();
    if (!player || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    const volume = volumeRef.current;
    const fadeSeconds = fadeDurationFromCurrentTime(fadeWindow, player.getCurrentTime(), fallbackFadeSeconds);
    fade(player, volume, 0, fadeSeconds, () => {
      if (fadeWindow) player.seekTo(fadeWindow.end, true);
      player.pauseVideo();
      transitionTimerRef.current = window.setTimeout(() => {
        const activePlayer = getPlayer();
        if (!activePlayer) return clearTransition();
        activePlayer.seekTo(nextStart, true);
        activePlayer.playVideo();
        previousTimeRef.current = nextStart;
        setStartAt(nextStart);
        if (fadeWindow || fallbackFadeSeconds > 0) {
          fade(activePlayer, 0, volume, playbackSettings.fadeInSeconds, clearTransition);
        } else {
          activePlayer.setVolume(volume);
          clearTransition();
        }
      }, playbackSettings.gapSeconds * 1000);
    }, Boolean(fadeWindow));
  }

  function fadeOutAndStop(
    end: number,
    fadeWindow: FadeWindow | null = null,
    fallbackFadeSeconds = playbackSettings.fadeOutSeconds,
    onStopped?: () => void,
  ) {
    const player = getPlayer();
    if (!player || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    const volume = volumeRef.current;
    const fadeSeconds = fadeDurationFromCurrentTime(fadeWindow, player.getCurrentTime(), fallbackFadeSeconds);
    fade(player, volume, 0, fadeSeconds, () => {
      const activePlayer = getPlayer();
      if (!activePlayer) return clearTransition();
      activePlayer.seekTo(end, true);
      activePlayer.pauseVideo();
      activePlayer.setVolume(volume);
      previousTimeRef.current = end;
      autoplayStopAtRef.current = end;
      setStartAt(end);
      clearTransition();
      onStopped?.();
    }, Boolean(fadeWindow));
  }

  useEffect(() => {
    transitionToSongRef.current = transitionToSong;
    fadeOutAndStopRef.current = fadeOutAndStop;
    playAnotherVideoRef.current = playAnotherVideo;
  });

  // Must stay above the effect that creates the player, which starts from here.
  useEffect(() => {
    openedRef.current ??= (() => {
      const place = openPagePlace("concert");
      return { place, saved: parseConcertPlace(place.read(), safeDuration) };
    })();
    const { place, saved } = openedRef.current;
    // A refresh or Back must never start the sound by itself, even on an autoplay link.
    if (saved || isReloadedDocument()) shouldAutoplayRef.current = false;
    if (saved) {
      restoredStartRef.current = saved.time;
      previousTimeRef.current = saved.time;
      setCurrentTime(saved.time);
      setOnlySongMode(saved.onlySongs);
      setAutoplayEnabled(saved.autoplay);
    }

    const save = () => {
      if (latestPlaceRef.current) place.save(latestPlaceRef.current);
    };
    const intervalId = window.setInterval(save, 2000);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [safeDuration, setAutoplayEnabled, setCurrentTime, setOnlySongMode]);

  useEffect(() => {
    latestPlaceRef.current = { time: currentTime, onlySongs: onlySongMode, autoplay: autoplayEnabled };
  }, [autoplayEnabled, currentTime, onlySongMode]);

  useEffect(() => {
    let cancelled = false;
    let stopPlacing = () => {};

    void loadYouTubeIframeApi()
      .then((api) => {
        const slot = playerHostRef.current;
        if (cancelled || !slot) return;

        const startTime = restoredStartRef.current ?? initialStart;
        const frame = claimPersistentYouTubePlayer(api, videoIdRef.current, startTime, {
          onReady: (event) => {
            if (cancelled || !isYouTubePlayer(event.target)) return;
            playerRef.current = event.target;
            // Before playing, YouTube reports 0 or a whole second just short of the song.
            const currentTime = Math.max(event.target.getCurrentTime(), startTime);
            previousTimeRef.current = currentTime;
            trackingTimeRef.current = currentTime;
            setCurrentTime(currentTime);
            setPlayerVolume(event.target, event.volume ?? event.target.getVolume());
            setPlayerState(event.target.getPlayerState());
            setIsPlayerReady(true);
            if (shouldAutoplayRef.current) event.target.playVideo();
          },
          onStateChange: (event) => {
            if (cancelled || !isYouTubePlayer(event.target)) return;
            const player = event.target;
            // Scrubbing back just after the end can send a stray ENDED mid-video.
            const isAtEnd = player.getCurrentTime() >= player.getDuration() - 5;
            if (event.data === YOUTUBE_PLAYER_ENDED && isAtEnd) playAnotherVideoRef.current();
            if (event.data === YOUTUBE_PLAYER_PLAYING) {
              const currentTime = player.getCurrentTime();
              const song = songsRef.current.find((item) => currentTime >= item.clipStart && currentTime < item.clipEnd);
              const songKey = `${videoIdRef.current}:${song?.index ?? "performance"}`;
              if (!playedSongKeysRef.current.has(songKey)) {
                playedSongKeysRef.current.add(songKey);
                trackEvent({ eventName: "song_play_started", source: "video_embed", performanceVideoId: videoIdRef.current, songIndex: song?.index });
              }
            }
            if (event.data !== YOUTUBE_PLAYER_BUFFERING && event.data !== YOUTUBE_PLAYER_CUED && event.data !== YOUTUBE_PLAYER_UNSTARTED) {
              const currentTime = player.getCurrentTime();
              previousTimeRef.current = currentTime;
              setCurrentTime(currentTime);
            }
            setPlayerState(event.data);
          },
        });

        const place = () => {
          const rect = slot.getBoundingClientRect();
          Object.assign(frame.style, {
            left: `${rect.left + window.scrollX}px`,
            top: `${rect.top + window.scrollY}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            visibility: "visible",
          });
        };
        place();
        const observer = new ResizeObserver(place);
        observer.observe(slot);
        observer.observe(document.body);
        window.addEventListener("resize", place);
        stopPlacing = () => {
          observer.disconnect();
          window.removeEventListener("resize", place);
        };
      })
      .catch(() => {
        // Native YouTube controls remain available if the API is unavailable.
      });

    return () => {
      cancelled = true;
      stopPlacing();
      clearTransition();
      releasePersistentYouTubePlayer(isAutoplayNavigatingRef.current);
      playerRef.current = null;
    };
  }, [initialStart, setCurrentTime]);

  useEffect(() => {
    if (!isPlayerReady || seekRequestId === 0) return;
    // Picking a song cancels the countdown; the end-of-concert stop also seeks, and must not.
    if (startAt !== autoplayStopAtRef.current && countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setAutoplayCountdown(null);
    }
    previousTimeRef.current = startAt;
    trackingTimeRef.current = startAt;
    const player = playerRef.current;
    if (isYouTubePlayer(player)) player.seekTo(Math.floor(startAt), true);
  }, [isPlayerReady, seekRequestId, startAt]);

  useEffect(() => {
    if (!isPlayerReady || playerState !== YOUTUBE_PLAYER_PLAYING) return;

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;
      if (!isYouTubePlayer(player) || player.getPlayerState() !== YOUTUBE_PLAYER_PLAYING) return;

      const currentTime = player.getCurrentTime();
      const previousTime = trackingTimeRef.current;
      trackingTimeRef.current = currentTime;
      if (previousTime === null) return;

      const delta = currentTime - previousTime;
      if (delta > 0 && delta <= 30) {
        void recordListeningProgress(videoIdRef.current, delta).catch(() => undefined);
      }
    }, 15000);

    return () => window.clearInterval(intervalId);
  }, [isPlayerReady, playerState, videoId]);

  useEffect(() => {
    if (!isPlayerReady || playerState !== YOUTUBE_PLAYER_PLAYING) return;

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;
      if (!isYouTubePlayer(player) || player.getPlayerState() !== YOUTUBE_PLAYER_PLAYING) return;
      setCurrentTime(player.getCurrentTime());
    }, 250);

    return () => window.clearInterval(intervalId);
  }, [isPlayerReady, playerState, setCurrentTime]);

  useEffect(() => {
    if (!isPlayerReady) return;
    previousTimeRef.current = playerRef.current?.getCurrentTime() ?? previousTimeRef.current;
  }, [isPlayerReady, onlySongMode]);

  useEffect(() => {
    if (!isPlayerReady || !onlySongMode || playerState !== YOUTUBE_PLAYER_PLAYING) return;

    const intervalId = window.setInterval(() => {
      const player = playerRef.current;
      if (!isYouTubePlayer(player) || player.getPlayerState() !== YOUTUBE_PLAYER_PLAYING) return;

      const currentTime = player.getCurrentTime();
      const playableSongs = songs.filter((song) => song.clipEnd > song.clipStart);
      const currentSongIndex = playableSongs.findIndex(
        (song) => currentTime >= song.clipStart && currentTime < song.clipEnd,
      );
      if (currentSongIndex >= 0) {
        const currentSong = playableSongs[currentSongIndex];
        const fadeWindow = getBuiltInFadeWindow(currentSong, playbackSettings.builtInFade);
        const fallbackFadeSeconds = playbackSettings.builtInFade ? 0 : playbackSettings.fadeOutSeconds;
        const transitionAt = fadeWindow?.start ?? (
          playbackSettings.builtInFade
            ? currentSong.clipEnd
            : Math.max(currentSong.clipStart, currentSong.clipEnd - playbackSettings.fadeOutSeconds)
        );
        if (currentTime >= transitionAt && !isTransitioningRef.current) {
          const nextSong = playableSongs[currentSongIndex + 1];
          if (nextSong) transitionToSongRef.current(nextSong.clipStart, fadeWindow, fallbackFadeSeconds);
          else fadeOutAndStopRef.current(currentSong.clipEnd, fadeWindow, fallbackFadeSeconds, playAnotherVideoRef.current);
          return;
        }
      }
      const action = findOnlySongModeAction(
        songs,
        previousTimeRef.current,
        currentTime,
      );
      previousTimeRef.current = currentTime;

      if (action === null) return;

      if (action.type === "stop") {
        const stopAt = Math.max(0, action.end);
        fadeOutAndStopRef.current(
          stopAt,
          null,
          playbackSettings.builtInFade ? 0 : playbackSettings.fadeOutSeconds,
          playAnotherVideoRef.current,
        );
        return;
      }

      previousTimeRef.current = action.start;
      transitionToSongRef.current(
        action.start,
        null,
        playbackSettings.builtInFade ? 0 : playbackSettings.fadeOutSeconds,
      );
    }, 250);

    return () => window.clearInterval(intervalId);
  }, [isPlayerReady, onlySongMode, playerState, playbackSettings, setStartAt, songs]);

  return (
    <div className="mb-4 md:max-w-[680px]">
      <div className="relative aspect-video rounded-[10px] overflow-hidden border border-border bg-black">
        <div ref={playerHostRef} className="absolute inset-0 h-full w-full" aria-label="Tiny Desk Concert" />
      </div>

      <PlayerControls
        currentTime={currentTime}
        rangeStart={0}
        rangeEnd={safeDuration}
        isPlaying={playerState === YOUTUBE_PLAYER_PLAYING}
        isReady={isPlayerReady}
        onTogglePlay={() => {
          const player = getPlayer();
          if (!player) return;
          if (playerState === YOUTUBE_PLAYER_PLAYING) player.pauseVideo();
          else {
            player.setVolume(volumeRef.current);
            player.playVideo();
          }
        }}
        onSeek={seekTo}
        onSkip={skipBy}
        volume={volume}
        onVolumeChange={(nextVolume) => {
          clearTransition();
          const player = getPlayer();
          if (player) setPlayerVolume(player, nextVolume);
        }}
        compact
        modeControl={
          <>
            <button
              type="button"
              aria-pressed={autoplayEnabled}
              onClick={() => {
                if (autoplayEnabled) cancelAutoplayCountdown();
                setAutoplayEnabled(!autoplayEnabled);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                autoplayEnabled
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-input text-muted-foreground hover:border-primary/50 hover:text-foreground"
              }`}
              title={autoplayEnabled ? "Turn off autoplay after this concert" : "Turn on autoplay after this concert"}
            >
              <Play aria-hidden size={13} className="fill-current" />
              <span className="hidden sm:inline">Autoplay</span>
            </button>
            <button
              type="button"
              aria-pressed={onlySongMode}
              onClick={() => setOnlySongMode(!onlySongMode)}
              data-feature-hint="only-song-mode"
              className={`group relative inline-flex shrink-0 items-center gap-1.5 overflow-hidden rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-all ${
                onlySongMode
                  ? "border-primary/60 bg-primary/15 text-primary shadow-[0_0_18px_oklch(0.68_0.17_25_/_0.25)]"
                  : "border-primary/30 bg-[linear-gradient(120deg,oklch(0.68_0.17_25_/_0.12),transparent)] text-foreground hover:-translate-y-px hover:border-primary/60 hover:shadow-[0_0_16px_oklch(0.68_0.17_25_/_0.18)]"
              }`}
              title="Skip applause and talk between mapped songs"
            >
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 -translate-x-full skew-x-[-20deg] bg-primary/25 transition-transform duration-500 group-hover:translate-x-[430%]" />
              <Music2 aria-hidden size={13} className="relative" />
              <span className="relative sm:hidden">Songs</span>
              <span className="relative hidden sm:inline">Only songs</span>
            </button>
          </>
        }
      />

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground" role="status" aria-live="polite">
        {autoplayCountdown !== null ? (
          <>
            Next concert starts in {autoplayCountdown}s.{" "}
            <button type="button" onClick={cancelAutoplayCountdown} className="font-semibold text-primary underline-offset-2 hover:underline">
              Cancel
            </button>
          </>
        ) : autoplayEnabled
          ? `Autoplay is on: when this concert ends, ${isSignedIn && autoplayCandidates.length > 0 ? "one of your most-played Tiny Desk concerts" : "a different Tiny Desk concert"} will start${onlySongMode ? " in Only songs mode" : ""}.`
          : "Autoplay is off: playback will stop when this concert ends."}
      </p>

      {onlySongMode && (
        <PlaybackCustomizer
          settings={playbackSettings}
          onSettingsChange={setPlaybackSettings}
          isSignedIn={isSignedIn}
        />
      )}
    </div>
  );
}
