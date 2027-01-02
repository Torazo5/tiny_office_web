import { claimPlayback, releasePlayback } from "@/lib/active-player";
import { findOnlySongModeAction } from "@/lib/only-song-mode";
import { parseConcertPlace } from "@/lib/playback-place";
import {
  findPlayable,
  firstSongStart,
  insertNext,
  queueTarget,
  replaceConcert,
  resumeTime,
  songAtTime,
  type PlaybackQueue,
  type QueueItem,
  type QueueTarget,
} from "@/lib/playback-queue";
import { DEFAULT_PLAYBACK_SETTINGS, normalizePlaybackSettings, type PlaybackSettings } from "@/lib/playback-settings";
import {
  equalPowerFadeGain,
  fadeDurationFromCurrentTime,
  getBuiltInFadeWindow,
  specialFadeOutGain,
  type FadeWindow,
} from "@/lib/playback-fade";
import { findSongNavigationTarget, type SongNavigationDirection } from "@/lib/song-navigation";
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
/** After this many videos in a row that YouTube refuses, the problem is not the videos. */
const MAX_FAILURES = 5;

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
  /** The random queue. It is kept when something else is played, so it can be picked up again. */
  queue: PlaybackQueue | null;
  /** True while the queue decides what plays. */
  isQueuePlaying: boolean;
  /** The visitor moved a queue of songs to the talk in a concert. The next song there joins the queue when it starts. */
  isBetweenSongs: boolean;
  /** YouTube could not play a video: it was skipped, or playback stopped there. */
  problem: "skipped" | "unplayable" | null;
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
  queue: null,
  isQueuePlaying: false,
  isBetweenSongs: false,
  problem: null,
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
  onQueueItemStarted: (target: QueueTarget) => void;
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
};

export const PLAYER_BAR_STORAGE_KEY = "tiny-office:player-bar";
const PREFERENCES_STORAGE_KEY = "tiny-office:playback-preferences";
/** Two keys: the place is saved every few seconds, the long list only when it changes. */
const QUEUE_STORAGE_KEY = "tiny-office:random-queue";
const QUEUE_PLACE_STORAGE_KEY = "tiny-office:random-queue-place";

/* Everything below is read back from browser storage, so every field is checked. */

function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}

function isPlayableConcert(value: unknown): value is PlayableConcert {
  const concert = value as Partial<PlayableConcert> | null | undefined;
  return Boolean(concert)
    && typeof concert!.videoId === "string" && typeof concert!.artist === "string"
    && Number.isFinite(concert!.duration) && Array.isArray(concert!.songs)
    && concert!.songs.every((song) =>
      song && typeof song.title === "string" && Number.isFinite(song.index) && Number.isFinite(song.clipStart) && Number.isFinite(song.clipEnd));
}

/** `time` is exactly where it was left: what the very end means depends on what was playing. */
export type SavedPlayback = { concert: PlayableConcert; time: number; isQueuePlaying: boolean; isBetweenSongs: boolean };

export function parseSavedPlayback(text: string | null): SavedPlayback | null {
  const saved = parseJson(text) as Partial<SavedPlayback> | null;
  if (!isPlayableConcert(saved?.concert)) return null;
  const { time } = saved;
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0) return null;
  return { concert: saved.concert, time, isQueuePlaying: saved.isQueuePlaying === true, isBetweenSongs: saved.isBetweenSongs === true };
}

export function parseSavedQueue(text: string | null, placeText: string | null): PlaybackQueue | null {
  const saved = parseJson(text) as Partial<PlaybackQueue> | null;
  const place = parseJson(placeText) as Partial<PlaybackQueue> | null;
  if (!saved || !Array.isArray(saved.items) || !saved.concerts || typeof saved.concerts !== "object") return null;
  const areItemsValid = saved.items.every((item: unknown) => {
    const { videoId, song } = (item ?? {}) as Partial<QueueItem>;
    return typeof videoId === "string" && (song === null || Number.isInteger(song));
  });
  if (!areItemsValid || !Object.values(saved.concerts).every(isPlayableConcert)) return null;
  const queue: PlaybackQueue = {
    kind: saved.kind === "concerts" ? "concerts" : "songs",
    items: saved.items,
    concerts: saved.concerts,
    position: Number.isInteger(place?.position) ? place!.position! : 0,
    resumeAt: Number.isFinite(place?.resumeAt) ? place!.resumeAt! : null,
    isResumeInTalk: place?.isResumeInTalk === true,
  };
  return queueTarget(queue) ? queue : null;
}

/** Whether previous or next has somewhere to go. */
export function canMove({ concert, queue, isQueuePlaying, time }: PlaybackState, direction: SongNavigationDirection) {
  if (queue && isQueuePlaying) {
    const step = direction === "next" ? 1 : -1;
    return findPlayable(queue, queue.position + step, step) !== null;
  }
  return concert !== null && findSongNavigationTarget(concert.songs, time, direction) !== null;
}

/** What the queue is playing, or null while it waits. */
export function playingTarget({ queue, isQueuePlaying }: Pick<PlaybackState, "queue" | "isQueuePlaying">) {
  return queue && isQueuePlaying ? queueTarget(queue) : null;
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
  /** The listener chose gaps and fades in this tab, so account defaults no longer apply. */
  private hasOwnSettings = false;
  /** Runs while a video is expected to start by itself. */
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  /** When a loading video was paused: YouTube can still start it just after that. */
  private pausedWhileLoadingAt = 0;
  private isFadeInPending = false;
  private isScrubbing = false;
  /** A queued song played to its end and nothing has followed it yet. */
  private isItemFinished = false;
  /** The place moved while the video was paused. It is only moved on play, because moving can start a video. */
  private isSeekDue = false;
  private direction: 1 | -1 = 1;
  private failures = 0;
  private startedItem: QueueItem | null = null;
  private savedQueue: Pick<PlaybackQueue, "items" | "concerts"> | null = null;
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
      const storage = this.deps.storage();
      const read = (key: string) => storage?.getItem(key) ?? null;
      const preferences = parseJson(read(PREFERENCES_STORAGE_KEY)) as Partial<PlaybackPreferences> | null;
      if (preferences) {
        this.hasOwnSettings = Boolean(preferences.settings);
        this.set({
          onlySongs: preferences.onlySongs === true,
          autoplay: preferences.autoplay !== false,
          ...(preferences.settings ? { settings: normalizePlaybackSettings(preferences.settings) } : {}),
        });
      }
      const queue = parseSavedQueue(read(QUEUE_STORAGE_KEY), read(QUEUE_PLACE_STORAGE_KEY));
      this.savedQueue = queue;
      this.set({ queue });
      saved = parseSavedPlayback(read(PLAYER_BAR_STORAGE_KEY));
    } catch {
      // Storage can be blocked; resuming is only a convenience.
    }
    if (!saved) return this.set({ isHydrated: true });
    const { queue } = this.state;
    const target = saved.isQueuePlaying && queue ? queueTarget(queue) : null;
    if (queue && target?.concert.videoId === saved.concert.videoId) {
      this.load(saved.concert, resumeTime(target, saved.time, saved.isBetweenSongs), { shouldPlay: false, queue });
    } else {
      this.load(saved.concert, parseConcertPlace(saved, saved.concert.duration)?.time ?? 0, { shouldPlay: false });
    }
    this.set({ isStarted: true, isHydrated: true });
    void this.prepareNext();
    this.save();
  }

  save() {
    const { concert, isStarted, isHydrated, time, onlySongs, autoplay, settings, queue, isQueuePlaying, isBetweenSongs } = this.state;
    this.savedAt = Date.now();
    try {
      const storage = this.deps.storage();
      const write = (key: string, value: unknown) =>
        value ? storage?.setItem(key, JSON.stringify(value)) : storage?.removeItem(key);
      write(PLAYER_BAR_STORAGE_KEY, isStarted && concert && { concert, time, isQueuePlaying, isBetweenSongs });
      write(PREFERENCES_STORAGE_KEY, { onlySongs, autoplay, settings: this.hasOwnSettings ? settings : undefined });
      // Before hydrating, a stored queue has not been read yet.
      if (!queue && !isHydrated) return;
      write(QUEUE_PLACE_STORAGE_KEY, queue && { position: queue.position, resumeAt: queue.resumeAt, isResumeInTalk: queue.isResumeInTalk });
      if (queue && queue.items === this.savedQueue?.items && queue.concerts === this.savedQueue.concerts) return;
      write(QUEUE_STORAGE_KEY, queue && { kind: queue.kind, items: queue.items, concerts: queue.concerts });
      this.savedQueue = queue;
    } catch {
      // Storage can be blocked or full.
    }
  }

  /** Shows a concert ready to play, without sound. Never replaces one that was started. */
  cue(concert: PlayableConcert, time: number) {
    if (!this.state.isStarted) this.load(concert, time, { shouldPlay: false });
  }

  /** Plays a concert, replacing whatever was in the player. Call it from a user action. */
  play(concert: PlayableConcert, time: number) {
    this.failures = 0;
    this.load(concert, time, { shouldPlay: true });
  }

  /** Without a `queue` in the options, a playing queue steps aside and waits. */
  private load(concert: PlayableConcert, time: number, { shouldPlay, queue, isFadingIn = false }: { shouldPlay: boolean; queue?: PlaybackQueue; isFadingIn?: boolean }) {
    const moved = queue ? songAtTime(queue, time) : null;
    this.clearTransition();
    this.cancelCountdown();
    this.stopWaiting();
    if (!queue) this.parkQueue();
    this.wantsToPlay = shouldPlay;
    this.askedToPlayAt = null;
    this.isScrubbing = false;
    this.isItemFinished = false;
    this.isSeekDue = false;
    this.startedItem = null;
    this.markTime(time);
    this.trackedAt = Date.now();
    this.set({
      concert,
      time,
      isPlaying: shouldPlay && this.player !== null,
      nextConcert: null,
      isStarted: shouldPlay,
      problem: null,
      isBetweenSongs: queue !== undefined && moved === null,
      ...(queue ? { queue: { ...(moved ?? queue), resumeAt: null }, isQueuePlaying: true } : {}),
    });
    void this.prepareNext();

    if (this.player) {
      this.playerVideoId = concert.videoId;
      this.pendingSeek = { time, until: Date.now() + 5000 };
      this.isFadeInPending = isFadingIn && this.state.settings.fadeInSeconds > 0;
      this.player.setVolume(this.isFadeInPending ? 0 : this.state.volume);
      if (shouldPlay) this.waitForStart();
      this.player.loadVideoById(concert.videoId, Math.max(0, time));
    } else if (!this.destroyVideo) {
      this.mount();
    }
    this.save();
  }

  /** The controls show a loading video as playing, but not forever. */
  private waitForStart() {
    this.loadTimer = setTimeout(() => {
      this.loadTimer = null;
      this.set({ isPlaying: false });
    }, FROZEN_MS + 1000);
  }

  private stopWaiting() {
    if (this.loadTimer !== null) clearTimeout(this.loadTimer);
    this.loadTimer = null;
    this.pausedWhileLoadingAt = 0;
  }

  /* ---- the random queue ---- */

  /** Starts a new queue at its current position. Call it from a user action. */
  startQueue(queue: PlaybackQueue) {
    this.playItem(queue, queue.position);
  }

  /** Carries on with a queue that stepped aside. */
  resumeQueue() {
    const { queue, isQueuePlaying } = this.state;
    const target = queue && !isQueuePlaying ? queueTarget(queue) : null;
    if (!queue || !target) return;
    this.playItem(queue, queue.position, { time: queue.resumeAt === null ? null : resumeTime(target, queue.resumeAt, queue.isResumeInTalk === true) });
  }

  /** Plays one item now, and the rest of the queue after it. */
  playInQueue(item: QueueItem) {
    const { queue } = this.state;
    if (queue) this.playItem(insertNext(queue, item), queue.position + 1);
  }

  goTo(position: number) {
    const { queue } = this.state;
    if (queue) this.playItem(queue, position);
  }

  private playItem(queue: PlaybackQueue, position: number, { time = null, isFadingIn = false, isRetry = false }: { time?: number | null; isFadingIn?: boolean; isRetry?: boolean } = {}) {
    const target = queueTarget(queue, position);
    if (!target) return;
    if (!isRetry) {
      this.failures = 0;
      this.direction = 1;
    }
    this.load(target.concert, time ?? target.start, { shouldPlay: true, queue: { ...queue, position }, isFadingIn });
  }

  private parkQueue() {
    const { queue, isQueuePlaying, isBetweenSongs, time } = this.state;
    if (!queue || !isQueuePlaying) return;
    this.set({ queue: { ...queue, resumeAt: this.isItemFinished ? null : time, isResumeInTalk: isBetweenSongs }, isQueuePlaying: false, isBetweenSongs: false });
  }

  private neighbor(direction: 1 | -1) {
    const { queue, isQueuePlaying } = this.state;
    return queue && isQueuePlaying ? findPlayable(queue, queue.position + direction, direction) : null;
  }

  /** The next or previous item of the queue, or song of the concert when no queue is playing. */
  move(direction: SongNavigationDirection) {
    const { queue, isQueuePlaying, concert, time } = this.state;
    if (queue && isQueuePlaying) {
      const step = direction === "next" ? 1 : -1;
      const position = this.neighbor(step);
      if (position === null) return;
      this.playItem(queue, position);
      this.direction = step;
    } else if (concert) {
      const start = findSongNavigationTarget(concert.songs, time, direction);
      if (start !== null) this.seek(start);
    }
  }

  /**
   * Picking a song on a record or concert page means hearing this concert, so a queue of songs steps aside.
   * In a queue of whole concerts this concert is already what plays, so there it only moves.
   */
  pickSong(seconds: number) {
    if (playingTarget(this.state)?.song) {
      this.parkQueue();
      this.set({ nextConcert: null });
      void this.prepareNext();
    }
    this.seek(seconds);
  }

  /** Tells the site once about each queued item that is really heard. */
  private reportItem() {
    const target = playingTarget(this.state);
    if (!target || this.state.isBetweenSongs || target.item === this.startedItem) return;
    this.startedItem = target.item;
    this.deps.onQueueItemStarted(target);
  }

  /** In the talk: the song that starts there becomes the current one. */
  private watchForSong(queue: PlaybackQueue, time: number) {
    const arrived = songAtTime(queue, time);
    if (!arrived) return;
    this.set({ queue: arrived, isBetweenSongs: false });
    this.reportItem();
  }

  private watchQueuedSong({ song, start, end }: QueueTarget & { song: PlayableSong }, time: number) {
    if (this.isTransitioning) return;
    const { settings } = this.state;
    const fadeSeconds = settings.builtInFade ? 0 : settings.fadeOutSeconds;
    const fadeWindow = getBuiltInFadeWindow(song, settings.builtInFade);
    if (time < (fadeWindow?.start ?? Math.max(start, end - fadeSeconds))) return;
    this.isTransitioning = true;
    const seconds = fadeDurationFromCurrentTime(fadeWindow, time, Math.min(fadeSeconds, Math.max(0, end - time)));
    this.fade(this.state.volume, 0, seconds, () => this.finishQueuedSong(end), Boolean(fadeWindow));
  }

  /** Autoplay is looked at here, at the very end, so switching it during the last seconds counts. */
  private finishQueuedSong(end: number) {
    const { queue, autoplay, settings } = this.state;
    const next = this.neighbor(1);
    this.player?.pauseVideo();
    this.isItemFinished = true;
    this.markTime(end);
    this.set({ time: end });
    if (!queue || !autoplay || next === null) return this.stopAfterItem();
    this.isTransitioning = true;
    this.gapTimer = setTimeout(() => this.playItem(queue, next, { isFadingIn: true }), settings.gapSeconds * 1000);
  }

  private stopAfterItem() {
    this.clearTransition();
    this.set({ isPlaying: false });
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
      onError: () => {
        if (session === this.session) this.handleError();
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
      this.isSeekDue = false;
      player.playVideo();
    }
  }

  /** Removed, private, blocked here, or not allowed outside YouTube. */
  private handleError() {
    const { queue, isQueuePlaying, autoplay } = this.state;
    this.clearTransition();
    this.stopWaiting();
    this.failures += 1;
    const canGoOn = this.wantsToPlay && this.failures < MAX_FAILURES;
    const next = this.neighbor(this.direction);
    if (canGoOn && queue && next !== null) {
      this.playItem(queue, next, { isRetry: true });
      this.set({ problem: "skipped" });
      return;
    }
    this.set({ isPlaying: false, problem: "unplayable" });
    if (canGoOn && !isQueuePlaying && autoplay) this.startCountdown();
  }

  private handleStateChange(data: number) {
    const player = this.player;
    const { concert } = this.state;
    if (!player || !concert) return;

    if (data === ENDED) {
      // Scrubbing back just after the end can send a stray ENDED mid-video.
      if (player.getCurrentTime() >= player.getDuration() - 5) {
        const target = playingTarget(this.state);
        if (target?.song) {
          if (!this.isTransitioning) this.finishQueuedSong(this.state.isBetweenSongs ? concert.duration : target.end);
          return;
        }
        this.set({ isPlaying: false });
        this.startCountdown();
      }
    } else if (data === PLAYING) {
      if (Date.now() - this.pausedWhileLoadingAt < 1500) {
        this.stopWaiting();
        player.pauseVideo();
        return;
      }
      this.stopWaiting();
      this.askedToPlayAt = null;
      this.failures = 0;
      claimPlayback(this, () => this.pause());
      this.cancelCountdown();
      this.seekIfDue();
      const time = this.readTime();
      if (time !== null) this.previousTime = time;
      this.set({ isPlaying: true, isStarted: true, ...(this.state.problem === "unplayable" ? { problem: null } : {}), ...(time === null ? {} : { time }) });
      if (this.isFadeInPending) {
        this.isFadeInPending = false;
        this.fade(0, this.state.volume, this.state.settings.fadeInSeconds, () => player.setVolume(this.state.volume));
      }
      this.reportItem();
      const song = concert.songs.find((item) => this.state.time >= item.clipStart && this.state.time < item.clipEnd);
      const key = `${concert.videoId}:${song?.index ?? "performance"}`;
      if (!this.playedSongKeys.has(key)) {
        this.playedSongKeys.add(key);
        this.deps.onSongStarted(concert.videoId, song?.index);
      }
      void this.prepareNext();
    } else if (data === PAUSED && !this.isTransitioning && this.loadTimer === null) {
      const time = this.readTime();
      this.set({ isPlaying: false, ...(time === null ? {} : { time }) });
      this.save();
    }
  }

  private seekIfDue() {
    if (this.isSeekDue) this.seekPlayer(this.state.time);
    this.isSeekDue = false;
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

    // Long enough to read that a video was skipped.
    if (this.state.problem && time - this.trackedTime > 10) this.set({ problem: null });

    const now = Date.now();
    if (now - this.savedAt >= 2000) this.save();
    if (now - this.trackedAt >= PROGRESS_INTERVAL_MS) {
      const heard = time - this.trackedTime;
      this.trackedAt = now;
      this.trackedTime = time;
      if (heard > 0 && heard <= 30) this.deps.recordProgress(concert.videoId, heard);
    }

    if (!this.isScrubbing) {
      const { queue, isBetweenSongs } = this.state;
      const target = playingTarget(this.state);
      if (queue && target && isBetweenSongs) this.watchForSong(queue, time);
      else if (target?.song) this.watchQueuedSong({ ...target, song: target.song }, time);
      else if (onlySongs) this.skipTalking(time);
    }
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
    if (this.fadeTimer !== null) clearInterval(this.fadeTimer);
    this.fadeTimer = null;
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
    const isVolumeChanged = this.isTransitioning || this.isFadeInPending || this.fadeTimer !== null;
    this.isFadeInPending = false;
    if (this.fadeTimer !== null) clearInterval(this.fadeTimer);
    if (this.gapTimer !== null) clearTimeout(this.gapTimer);
    this.fadeTimer = null;
    this.gapTimer = null;
    this.gapTarget = null;
    if (isVolumeChanged) this.player?.setVolume(this.state.volume);
    this.isTransitioning = false;
  }

  pause() {
    const target = this.gapTarget;
    const isLoading = this.loadTimer !== null;
    this.stopWaiting();
    if (isLoading) this.pausedWhileLoadingAt = Date.now();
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
    this.stopWaiting();
    const { queue, autoplay, problem } = this.state;
    const target = playingTarget(this.state);
    if (queue && target && (this.isItemFinished || problem === "unplayable")) {
      // After the end, play carries on with autoplay, and plays the song again without it.
      const next = this.neighbor(1);
      if (next !== null && (autoplay || problem)) return this.playItem(queue, next);
      this.isItemFinished = false;
      this.markTime(target.start);
      this.seekPlayer(target.start);
      this.set({ time: target.start, isBetweenSongs: false });
    }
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
    this.seekIfDue();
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
    const wasInGap = this.gapTimer !== null;
    this.clearTransition();
    this.cancelCountdown();
    this.isScrubbing = !isFinal;
    this.isItemFinished = false;
    this.isSeekDue = false;
    this.markTime(time);
    this.set({ time });
    const { queue, isQueuePlaying, isPlaying } = this.state;
    if (isFinal && queue && isQueuePlaying) {
      const moved = songAtTime(queue, time);
      this.set({ queue: moved ?? queue, isBetweenSongs: moved === null });
      if (isPlaying) this.reportItem();
    }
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
    if (change.settings) this.hasOwnSettings = true;
    this.set(change);
    if (change.autoplay === false) {
      this.cancelCountdown();
      // In the silence before the next song of the queue: stay at the end of this one.
      if (this.gapTimer !== null && this.isItemFinished) this.stopAfterItem();
    }
    if (change.onlySongs === false && !playingTarget(this.state)?.song) this.playTalkAgain();
    void this.prepareNext();
    this.save();
  }

  /** Only songs was switched off while it was skipping the talk, or had just stopped before it. */
  private playTalkAgain() {
    const isStoppedEarly = this.countdownTimer !== null && this.player?.getPlayerState() === PAUSED;
    const isInGap = this.gapTarget !== null;
    if (this.isTransitioning) this.clearTransition();
    if (!isStoppedEarly && !isInGap) return;
    this.cancelCountdown();
    this.player?.playVideo();
  }

  /** An account's default gaps and fades, until the listener chooses others in this tab. */
  offerSettings(settings: PlaybackSettings) {
    this.hydrate();
    if (!this.hasOwnSettings) this.set({ settings: normalizePlaybackSettings(settings) });
  }

  /** The concert's page has fresher songs, for example after choosing a listening preset. */
  updateConcert(concert: PlayableConcert) {
    const before = playingTarget(this.state);
    const { queue } = this.state;
    if (queue) this.set({ queue: replaceConcert(queue, concert) });
    if (this.state.concert?.videoId === concert.videoId) this.set({ concert });
    const after = playingTarget(this.state);
    if (before?.song && after?.song && (before.start !== after.start || before.end !== after.end)) this.keepInSong(after);
  }

  /** The current queued song has new times: its place must not end up in the talk or in another song. */
  private keepInSong(target: QueueTarget) {
    const { time, isPlaying, isBetweenSongs } = this.state;
    if (this.isItemFinished) {
      this.markTime(target.end);
      return this.set({ time: target.end });
    }
    if (isBetweenSongs || this.isTransitioning) return;
    // While it plays, a song that is over by its new times ends by itself.
    if (isPlaying) return time < target.start ? this.seek(target.start) : undefined;
    const place = resumeTime(target, time, false);
    if (place === time) return;
    this.markTime(place);
    this.set({ time: place });
    this.isSeekDue = true;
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
    this.stopWaiting();
    this.parkQueue();
    this.wantsToPlay = false;
    this.unmount();
    this.nextRequest = null;
    releasePlayback(this);
    const { slot, volume, isPageCovered, queue, onlySongs, autoplay, settings } = this.state;
    this.set({ ...INITIAL_PLAYBACK_STATE, slot, volume, isPageCovered, queue, onlySongs, autoplay, settings, isHydrated: true });
    this.save();
  }

  /** Leaving a concert page: one that was never played does not follow the visitor. */
  leave(videoId: string) {
    if (!this.state.isStarted && this.state.concert?.videoId === videoId) this.close();
  }

  /** Picks the next concert early: a silent background tab may be too slow to do it at the end. */
  private prepareNext() {
    const { concert, autoplay, isStarted, queue, isQueuePlaying } = this.state;
    if (queue && isQueuePlaying) {
      this.nextRequest = null;
      const next = this.neighbor(1);
      this.set({ nextConcert: next === null ? null : queueTarget(queue, next)!.concert });
      return null;
    }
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
    if (this.state.isQueuePlaying && this.neighbor(1) === null) return;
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
    const position = this.neighbor(1);
    if (this.state.queue && position !== null) return this.playItem(this.state.queue, position);
    const previous = this.state.concert;
    const next = this.state.nextConcert ?? await this.prepareNext();
    const { concert, isPlaying, autoplay } = this.state;
    // The listener may have moved on while the next concert was being fetched.
    if (!previous || !next || concert?.videoId !== previous.videoId || isPlaying || !autoplay) return;
    this.load(next, firstSongStart(next), { shouldPlay: true });
    this.advanceListeners.forEach((listener) => listener(previous, next));
  }
}
