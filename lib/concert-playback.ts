import { claimPlayback, releasePlayback } from "@/lib/active-player";
import { findOnlySongModeAction } from "@/lib/only-song-mode";
import { parseConcertPlace } from "@/lib/playback-place";
import { DEFAULT_PLAYBACK_SETTINGS, normalizePlaybackSettings, type PlaybackSettings } from "@/lib/playback-settings";
import {
  equalPowerFadeGain,
  fadeDurationFromCurrentTime,
  getBuiltInFadeWindow,
  specialFadeOutGain,
  type FadeWindow,
} from "@/lib/playback-fade";
import type { Song } from "@/lib/types";
import type { YouTubePlayer, YouTubePlayerEvents } from "@/lib/youtube-iframe-api";

const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;

const TICK_MS = 250;
const PROGRESS_INTERVAL_MS = 15_000;
const COUNTDOWN_SECONDS = 5;
/** A player that has not reacted to a press on play for this long is frozen. */
const FROZEN_MS = 3000;

export type PlayableSong = Pick<Song, "index" | "title" | "clipStart" | "clipEnd" | "overlapDetected" | "fadeOutStart" | "fadeOutEnd">;
export type PlayableConcert = { videoId: string; artist: string; duration: number; songs: PlayableSong[] };
export type PlaybackPreferences = { onlySongs: boolean; autoplay: boolean; settings: PlaybackSettings };

export type PlaybackState = PlaybackPreferences & {
  /** The concert in the player, whether or not it has been played yet. */
  concert: PlayableConcert | null;
  /** Once played, a concert stays in the player bar while the visitor moves around. */
  isStarted: boolean;
  isReady: boolean;
  isPlaying: boolean;
  time: number;
  volume: number;
  /** Seconds until the next concert, or null when none is about to start. */
  countdown: number | null;
  nextConcert: PlayableConcert | null;
  /** Holds the YouTube iframe. It never moves in the DOM, because that would reload the video. */
  frame: HTMLElement | null;
  /** Where the concert's own page wants the video, while that page is open. */
  slot: HTMLElement | null;
  /** True while a dialog or guide is open. Nothing may cover the video, so it leaves the page for the bar. */
  isPageCovered: boolean;
  /** False until the player saved before a refresh, if any, has been looked up. */
  isHydrated: boolean;
};

export const INITIAL_PLAYBACK_STATE: PlaybackState = {
  concert: null,
  isStarted: false,
  isReady: false,
  isPlaying: false,
  time: 0,
  volume: 100,
  countdown: null,
  nextConcert: null,
  frame: null,
  slot: null,
  isPageCovered: false,
  isHydrated: false,
  onlySongs: false,
  autoplay: true,
  settings: DEFAULT_PLAYBACK_SETTINGS,
};

export type MountedVideo = { frame: HTMLElement; destroy: () => void };

export type PlaybackDependencies = {
  mountVideo: (videoId: string, startSeconds: number, events: YouTubePlayerEvents) => Promise<MountedVideo>;
  fetchNextConcert: (videoId: string) => Promise<PlayableConcert | null>;
  recordProgress: (videoId: string, seconds: number) => void;
  onSongStarted: (videoId: string, songIndex: number | undefined) => void;
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
};

export const PLAYER_BAR_STORAGE_KEY = "tiny-office:player-bar";

export type SavedPlayback = PlaybackPreferences & { concert: PlayableConcert; time: number };

/** Read back from browser storage, so every field is checked. */
export function parseSavedPlayback(text: string | null): SavedPlayback | null {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<SavedPlayback> | null;
    const concert = saved?.concert;
    if (!concert || typeof concert.videoId !== "string" || typeof concert.artist !== "string") return null;
    if (!Number.isFinite(concert.duration) || !Array.isArray(concert.songs)) return null;
    const areSongsValid = concert.songs.every((song) =>
      song && typeof song.title === "string" && Number.isFinite(song.index) && Number.isFinite(song.clipStart) && Number.isFinite(song.clipEnd));
    const place = parseConcertPlace(saved, concert.duration);
    if (!areSongsValid || !place) return null;
    return { concert, ...place, settings: normalizePlaybackSettings(saved?.settings) };
  } catch {
    return null;
  }
}

/**
 * The concert player, living outside React so it outlasts any page. The concert
 * page and the player bar are two views of it.
 */
export class ConcertPlayback {
  private state = INITIAL_PLAYBACK_STATE;
  private listeners = new Set<() => void>();
  private advanceListeners = new Set<(previous: PlayableConcert, next: PlayableConcert) => void>();
  private player: YouTubePlayer | null = null;
  private destroyVideo: (() => void) | null = null;
  /** Changes whenever the iframe is replaced, so late events from an old one are ignored. */
  private session = 0;
  private playerVideoId: string | null = null;
  private wantsToPlay = false;
  /** When the listener pressed play, until YouTube reacts. */
  private askedToPlayAt: number | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private isTransitioning = false;
  /** Set during the silence between two songs: where playback picks up again. */
  private gapTarget: number | null = null;
  /** YouTube briefly reports the old time after a seek or load. */
  private pendingSeek: { time: number; until: number } | null = null;
  private previousTime = 0;
  private trackedTime = 0;
  private trackedAt = 0;
  private savedAt = 0;
  private playedSongKeys = new Set<string>();
  private nextRequest: { videoId: string; promise: Promise<PlayableConcert | null> } | null = null;
  private covers = 0;
  private deps: PlaybackDependencies;

  constructor(deps: PlaybackDependencies) {
    this.deps = deps;
  }

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Called when autoplay moves on to another concert by itself. */
  onAdvance = (listener: (previous: PlayableConcert, next: PlayableConcert) => void) => {
    this.advanceListeners.add(listener);
    return () => { this.advanceListeners.delete(listener); };
  };

  private set(change: Partial<PlaybackState>) {
    const keys = Object.keys(change) as (keyof PlaybackState)[];
    if (keys.every((key) => Object.is(this.state[key], change[key]))) return;
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  /** After a full page load, brings the bar back paused where it was. Safe to call repeatedly. */
  hydrate() {
    if (this.state.isHydrated) return;
    let saved: SavedPlayback | null = null;
    try {
      saved = parseSavedPlayback(this.deps.storage()?.getItem(PLAYER_BAR_STORAGE_KEY) ?? null);
    } catch {
      // Storage can be blocked; resuming is only a convenience.
    }
    if (!saved) return this.set({ isHydrated: true });
    const { concert, time, ...preferences } = saved;
    this.load(concert, time, preferences, false);
    this.set({ isStarted: true, isHydrated: true });
  }

  save() {
    const { concert, isStarted, time, onlySongs, autoplay, settings } = this.state;
    this.savedAt = Date.now();
    try {
      if (!isStarted || !concert) this.deps.storage()?.removeItem(PLAYER_BAR_STORAGE_KEY);
      else this.deps.storage()?.setItem(PLAYER_BAR_STORAGE_KEY, JSON.stringify({ concert, time, onlySongs, autoplay, settings }));
    } catch {
      // Storage can be blocked or full.
    }
  }

  /** Shows a concert ready to play, without sound. Never replaces one that was started. */
  cue(concert: PlayableConcert, time: number, preferences: PlaybackPreferences) {
    if (!this.state.isStarted) this.load(concert, time, preferences, false);
  }

  /** Plays a concert, replacing whatever was in the player. Call it from a user action. */
  play(concert: PlayableConcert, time: number, preferences: PlaybackPreferences) {
    this.load(concert, time, preferences, true);
  }

  private load(concert: PlayableConcert, time: number, preferences: PlaybackPreferences, shouldPlay: boolean) {
    this.clearTransition();
    this.cancelCountdown();
    this.wantsToPlay = shouldPlay;
    this.askedToPlayAt = null;
    this.markTime(time);
    this.trackedAt = Date.now();
    this.set({ concert, ...preferences, time, isPlaying: false, nextConcert: null, isStarted: shouldPlay });
    this.prepareNext();

    if (this.player) {
      this.playerVideoId = concert.videoId;
      this.pendingSeek = { time, until: Date.now() + 5000 };
      this.player.setVolume(this.state.volume);
      this.player.loadVideoById(concert.videoId, Math.max(0, time));
    } else if (!this.destroyVideo) {
      this.mount();
    }
    this.save();
  }

  private mount() {
    const session = ++this.session;
    const { concert, time } = this.state;
    if (!concert) return;
    let isCancelled = false;
    this.destroyVideo = () => { isCancelled = true; };
    this.playerVideoId = concert.videoId;
    this.deps.mountVideo(concert.videoId, time, {
      onReady: (event) => {
        if (session === this.session) this.handleReady(event.target as YouTubePlayer);
      },
      onStateChange: (event) => {
        if (session === this.session && this.player) this.handleStateChange(event.data);
      },
    }).then(({ frame, destroy }) => {
      if (isCancelled) return destroy();
      this.destroyVideo = destroy;
      this.set({ frame });
    }).catch(() => {
      // YouTube is blocked or offline. Pressing play tries again.
      if (session === this.session) this.destroyVideo = null;
    });
  }

  private handleReady(player: YouTubePlayer) {
    const { concert, time } = this.state;
    if (!concert) return;
    this.player = player;
    this.ticker = setInterval(() => this.tick(), TICK_MS);
    this.set({ isReady: true, volume: Math.min(100, Math.max(0, player.getVolume())) });
    // Another concert or song was picked while YouTube was still loading.
    if (this.playerVideoId !== concert.videoId) {
      this.playerVideoId = concert.videoId;
      this.pendingSeek = { time, until: Date.now() + 5000 };
      player.loadVideoById(concert.videoId, time);
      return;
    }
    if (this.wantsToPlay) {
      // The iframe was created with a whole-second start, which can land just before the song.
      if (time > 0) this.seekPlayer(time);
      player.playVideo();
    }
  }

  private handleStateChange(data: number) {
    const player = this.player;
    const { concert } = this.state;
    if (!player || !concert) return;

    if (data === ENDED) {
      // Scrubbing back just after the end can send a stray ENDED mid-video.
      if (player.getCurrentTime() >= player.getDuration() - 5) {
        this.set({ isPlaying: false });
        this.startCountdown();
      }
    } else if (data === PLAYING) {
      this.askedToPlayAt = null;
      claimPlayback(this, () => this.pause());
      this.cancelCountdown();
      const time = this.readTime();
      if (time !== null) this.previousTime = time;
      this.set({ isPlaying: true, isStarted: true, ...(time === null ? {} : { time }) });
      const song = concert.songs.find((item) => this.state.time >= item.clipStart && this.state.time < item.clipEnd);
      const key = `${concert.videoId}:${song?.index ?? "performance"}`;
      if (!this.playedSongKeys.has(key)) {
        this.playedSongKeys.add(key);
        this.deps.onSongStarted(concert.videoId, song?.index);
      }
      this.prepareNext();
    } else if (data === PAUSED && !this.isTransitioning) {
      const time = this.readTime();
      this.set({ isPlaying: false, ...(time === null ? {} : { time }) });
      this.save();
    }
  }

  /** The player's time, or null while it still reports the one from before a seek. */
  private readTime() {
    const time = this.player?.getCurrentTime();
    if (time === undefined || !Number.isFinite(time)) return null;
    if (this.pendingSeek) {
      if (Date.now() < this.pendingSeek.until && Math.abs(time - this.pendingSeek.time) > 2) return null;
      this.pendingSeek = null;
    }
    return time;
  }

  private markTime(time: number) {
    this.previousTime = time;
    this.trackedTime = time;
  }

  private seekPlayer(time: number) {
    this.pendingSeek = { time, until: Date.now() + 1500 };
    this.player?.seekTo(time, true);
  }

  private tick() {
    const player = this.player;
    const { concert, onlySongs } = this.state;
    if (!player || !concert || player.getPlayerState() !== PLAYING) return;
    const time = this.readTime();
    if (time === null) return;
    this.set({ time });

    const now = Date.now();
    if (now - this.savedAt >= 2000) this.save();
    if (now - this.trackedAt >= PROGRESS_INTERVAL_MS) {
      const heard = time - this.trackedTime;
      this.trackedAt = now;
      this.trackedTime = time;
      if (heard > 0 && heard <= 30) this.deps.recordProgress(concert.videoId, heard);
    }

    if (onlySongs) this.skipTalking(time);
    this.previousTime = time;
  }

  private skipTalking(time: number) {
    if (this.isTransitioning) return;
    const { concert, settings } = this.state;
    const songs = (concert?.songs ?? []).filter((song) => song.clipEnd > song.clipStart);
    const fadeSeconds = settings.builtInFade ? 0 : settings.fadeOutSeconds;
    const current = songs.findIndex((song) => time >= song.clipStart && time < song.clipEnd);
    if (current >= 0) {
      const song = songs[current];
      const fadeWindow = getBuiltInFadeWindow(song, settings.builtInFade);
      const transitionAt = fadeWindow?.start ?? Math.max(song.clipStart, song.clipEnd - fadeSeconds);
      if (time < transitionAt) return;
      const next = songs[current + 1];
      if (next) this.fadeToSong(next.clipStart, fadeWindow, fadeSeconds);
      else this.fadeToEnd(song.clipEnd, fadeWindow, fadeSeconds);
      return;
    }
    const action = findOnlySongModeAction(songs, this.previousTime, time);
    if (action?.type === "seek") this.fadeToSong(action.start, null, fadeSeconds);
    else if (action?.type === "stop") this.fadeToEnd(action.end, null, fadeSeconds);
  }

  private fade(from: number, to: number, seconds: number, onComplete: () => void, isEqualPower = false) {
    if (seconds <= 0) {
      this.player?.setVolume(to);
      return onComplete();
    }
    const startedAt = performance.now();
    const step = () => {
      const progress = Math.min(1, (performance.now() - startedAt) / (seconds * 1000));
      const volume = to === 0
        ? from * (isEqualPower ? equalPowerFadeGain(progress) : specialFadeOutGain(progress, seconds))
        : from + (to - from) * progress;
      this.player?.setVolume(Math.round(volume));
      if (progress < 1) return;
      if (this.fadeTimer !== null) clearInterval(this.fadeTimer);
      this.fadeTimer = null;
      onComplete();
    };
    this.fadeTimer = setInterval(step, 50);
  }

  private fadeToSong(start: number, fadeWindow: FadeWindow | null, fallbackSeconds: number) {
    const player = this.player;
    if (!player || this.isTransitioning) return;
    this.isTransitioning = true;
    const seconds = fadeDurationFromCurrentTime(fadeWindow, player.getCurrentTime(), fallbackSeconds);
    this.fade(this.state.volume, 0, seconds, () => {
      player.pauseVideo();
      this.gapTarget = start;
      this.gapTimer = setTimeout(() => {
        this.gapTarget = null;
        const { settings, volume } = this.state;
        this.markTime(start);
        this.seekPlayer(start);
        player.playVideo();
        this.set({ time: start });
        if (fadeWindow || fallbackSeconds > 0) this.fade(0, volume, settings.fadeInSeconds, () => this.clearTransition());
        else this.clearTransition();
      }, this.state.settings.gapSeconds * 1000);
    }, Boolean(fadeWindow));
  }

  private fadeToEnd(end: number, fadeWindow: FadeWindow | null, fallbackSeconds: number) {
    const player = this.player;
    if (!player || this.isTransitioning) return;
    this.isTransitioning = true;
    const seconds = fadeDurationFromCurrentTime(fadeWindow, player.getCurrentTime(), fallbackSeconds);
    this.fade(this.state.volume, 0, seconds, () => {
      player.pauseVideo();
      this.markTime(end);
      this.seekPlayer(end);
      this.set({ time: end, isPlaying: false });
      this.clearTransition();
      this.startCountdown();
    }, Boolean(fadeWindow));
  }

  /** Ends any fade or gap and puts the volume back. */
  private clearTransition() {
    if (this.fadeTimer !== null) clearInterval(this.fadeTimer);
    if (this.gapTimer !== null) clearTimeout(this.gapTimer);
    this.fadeTimer = null;
    this.gapTimer = null;
    this.gapTarget = null;
    if (this.isTransitioning) this.player?.setVolume(this.state.volume);
    this.isTransitioning = false;
  }

  pause() {
    const target = this.gapTarget;
    this.wantsToPlay = false;
    this.askedToPlayAt = null;
    this.clearTransition();
    this.cancelCountdown();
    this.player?.pauseVideo();
    // Paused in the silence between songs: play again from the next song.
    if (target !== null) {
      this.markTime(target);
      this.seekPlayer(target);
      this.set({ time: target });
    }
    this.set({ isPlaying: false });
  }

  resume() {
    this.cancelCountdown();
    this.wantsToPlay = true;
    this.set({ isStarted: true });
    // YouTube's player can hang after switching videos. The first press still tries it,
    // because the browser may only have blocked autoplay; a second press replaces it.
    if (this.askedToPlayAt !== null && Date.now() - this.askedToPlayAt >= FROZEN_MS) this.unmount();
    this.askedToPlayAt ??= Date.now();
    if (!this.player) {
      if (!this.destroyVideo) this.mount();
      return;
    }
    this.player.setVolume(this.state.volume);
    this.player.playVideo();
  }

  toggle() {
    if (this.state.isPlaying) this.pause();
    else this.resume();
  }

  /** Moves within the concert. A paused video stays paused. */
  seek(seconds: number, isFinal = true) {
    const { concert } = this.state;
    if (!concert) return;
    const time = Math.min(Math.max(0, seconds), Math.max(0, concert.duration));
    const wasInGap = this.gapTarget !== null;
    this.clearTransition();
    this.cancelCountdown();
    this.markTime(time);
    this.set({ time });
    if (!this.player) return;
    this.pendingSeek = { time, until: Date.now() + 1500 };
    this.player.seekTo(time, isFinal);
    if (wasInGap) this.player.playVideo();
  }

  setVolume(volume: number) {
    const next = Math.min(100, Math.max(0, Math.round(volume)));
    this.set({ volume: next });
    if (!this.isTransitioning) this.player?.setVolume(next);
  }

  setPreferences(change: Partial<PlaybackPreferences>) {
    if (change.autoplay === false) this.cancelCountdown();
    this.set(change);
    this.prepareNext();
    this.save();
  }

  /** The concert's page has fresher songs, for example after choosing a listening preset. */
  updateConcert(concert: PlayableConcert) {
    if (this.state.concert?.videoId !== concert.videoId) return;
    this.set({ concert });
  }

  setSlot(slot: HTMLElement) {
    this.set({ slot });
    return () => {
      if (this.state.slot === slot) this.set({ slot: null });
    };
  }

  /** Call while something is open over the page. Returns the function that undoes it. */
  coverPage() {
    this.covers += 1;
    this.set({ isPageCovered: true });
    let isDone = false;
    return () => {
      if (isDone) return;
      isDone = true;
      this.covers -= 1;
      this.set({ isPageCovered: this.covers > 0 });
    };
  }

  /** Lays the video over a place on the page, hands it to the player bar, or puts a silent one away. */
  placeFrame(place: DOMRect | "bar" | "away") {
    const { frame } = this.state;
    if (!frame) return;
    frame.dataset.place = typeof place === "string" ? place : "page";
    Object.assign(frame.style, typeof place === "string"
      ? { left: "", top: "", width: "", height: "" }
      : {
          left: `${place.left + window.scrollX}px`,
          top: `${place.top + window.scrollY}px`,
          width: `${place.width}px`,
          height: `${place.height}px`,
        });
  }

  private unmount() {
    this.session += 1;
    this.askedToPlayAt = null;
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
    this.player = null;
    this.playerVideoId = null;
    this.destroyVideo?.();
    this.destroyVideo = null;
    this.set({ frame: null, isReady: false });
  }

  /** Stops, and removes the player. */
  close() {
    this.clearTransition();
    this.cancelCountdown();
    this.wantsToPlay = false;
    this.unmount();
    this.nextRequest = null;
    releasePlayback(this);
    const { slot, volume, isPageCovered } = this.state;
    this.set({ ...INITIAL_PLAYBACK_STATE, slot, volume, isPageCovered, isHydrated: true });
    this.save();
  }

  /** Leaving a concert page: one that was never played does not follow the visitor. */
  leave(videoId: string) {
    if (!this.state.isStarted && this.state.concert?.videoId === videoId) this.close();
  }

  /** Picks the next concert early: a silent background tab may be too slow to do it at the end. */
  private prepareNext() {
    const { concert, autoplay, isStarted } = this.state;
    if (!concert || !autoplay || !isStarted) return null;
    if (this.nextRequest?.videoId !== concert.videoId) {
      const request = {
        videoId: concert.videoId,
        promise: this.deps.fetchNextConcert(concert.videoId).catch(() => null).then((next) => {
          if (this.nextRequest === request) {
            if (next) this.set({ nextConcert: next });
            else this.nextRequest = null;
          }
          return next;
        }),
      };
      this.nextRequest = request;
    }
    return this.nextRequest.promise;
  }

  private startCountdown() {
    if (!this.state.autoplay || this.countdownTimer !== null) return;
    void this.prepareNext();
    // Count against the clock: hidden tabs can delay or skip ticks.
    const deadline = Date.now() + COUNTDOWN_SECONDS * 1000;
    this.set({ countdown: COUNTDOWN_SECONDS });
    this.countdownTimer = setInterval(() => {
      const remaining = Math.round((deadline - Date.now()) / 1000);
      if (remaining > 0) return this.set({ countdown: remaining });
      this.cancelCountdown();
      void this.advance();
    }, 1000);
  }

  cancelCountdown() {
    if (this.countdownTimer !== null) clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    this.set({ countdown: null });
  }

  private async advance() {
    const previous = this.state.concert;
    const next = this.state.nextConcert ?? await this.prepareNext();
    const { concert, isPlaying, onlySongs, autoplay, settings } = this.state;
    // The listener may have moved on while the next concert was being fetched.
    if (!previous || !next || concert?.videoId !== previous.videoId || isPlaying || !autoplay) return;
    this.load(next, next.songs[0]?.clipStart ?? 0, { onlySongs, autoplay, settings }, true);
    this.advanceListeners.forEach((listener) => listener(previous, next));
  }
}
