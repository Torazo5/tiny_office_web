"use client";

export type YouTubePlayer = {
  destroy: () => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  getVolume: () => number;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  pauseVideo: () => void;
  playVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
};

export type YouTubePlayerEvent = { target: unknown };
export type YouTubeStateChangeEvent = { data: number; target: unknown };

export type YouTubePlayerEvents = {
  onReady: (event: YouTubePlayerEvent) => void;
  onStateChange: (event: YouTubeStateChangeEvent) => void;
};

export type YouTubeApi = {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, number | string>;
      events: YouTubePlayerEvents;
    },
  ) => unknown;
};

type YouTubeWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
  __tinyOfficeYouTubeApiPromise?: Promise<YouTubeApi>;
};

const YOUTUBE_IFRAME_API_URL = "https://www.youtube.com/iframe_api";

function youtubeWindow() {
  return window as YouTubeWindow;
}

export function isYouTubeApi(value: unknown): value is YouTubeApi {
  return Boolean(
    value &&
      typeof value === "object" &&
      "Player" in value &&
      typeof value.Player === "function",
  );
}

export function isYouTubePlayer(value: unknown): value is YouTubePlayer {
  if (!value || typeof value !== "object") return false;
  const player = value as Record<string, unknown>;
  return [
    "destroy",
    "getCurrentTime",
    "getPlayerState",
    "getVolume",
    "loadVideoById",
    "pauseVideo",
    "playVideo",
    "seekTo",
    "setVolume",
  ].every((method) => typeof player[method] === "function");
}

export function loadYouTubeIframeApi() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("The YouTube IFrame API requires a browser."));
  }

  const currentWindow = youtubeWindow();
  if (isYouTubeApi(currentWindow.YT)) return Promise.resolve(currentWindow.YT);
  if (currentWindow.__tinyOfficeYouTubeApiPromise) {
    return currentWindow.__tinyOfficeYouTubeApiPromise;
  }

  const promise = new Promise<YouTubeApi>((resolve, reject) => {
    const previousReady = currentWindow.onYouTubeIframeAPIReady;
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      currentWindow.__tinyOfficeYouTubeApiPromise = undefined;
      reject(error);
    };

    currentWindow.onYouTubeIframeAPIReady = () => {
      try {
        previousReady?.();
      } catch {
        // A separate integration must not prevent this app from resolving.
      }

      const api = currentWindow.YT;
      if (isYouTubeApi(api)) {
        if (!settled) {
          settled = true;
          resolve(api);
        }
      } else {
        fail(new Error("The YouTube IFrame API loaded without YT.Player."));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_URL}"]`,
    );
    if (existingScript) return;

    const script = document.createElement("script");
    script.src = YOUTUBE_IFRAME_API_URL;
    script.onerror = () => fail(new Error("Unable to load the YouTube IFrame Player API."));
    document.head.append(script);
  });

  currentWindow.__tinyOfficeYouTubeApiPromise = promise;
  return promise;
}

export function createYouTubePlayer(
  api: YouTubeApi,
  host: HTMLElement,
  videoId: string,
  events: YouTubePlayerEvents,
  startSeconds = 0,
) {
  const created = new api.Player(host, {
    videoId,
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      origin: window.location.origin,
      start: Math.max(0, Math.floor(startSeconds)),
    },
    events,
  });

  return isYouTubePlayer(created) ? created : null;
}

/**
 * One concert-page player that survives navigation between concerts, so
 * autoplay swaps the video inside the same iframe instead of remounting it.
 * The iframe lives in <body> and is positioned over the current page's slot:
 * re-parenting an iframe reloads it, and a fresh iframe usually can't start
 * audio in a hidden tab.
 */
type PersistentPlayer = {
  frame: HTMLDivElement;
  player: YouTubePlayer | null;
  videoId: string;
  events: YouTubePlayerEvents | null;
  releaseTimer: number | null;
};

let persistentPlayer: PersistentPlayer | null = null;

export function claimPersistentYouTubePlayer(
  api: YouTubeApi,
  videoId: string,
  startSeconds: number,
  events: YouTubePlayerEvents,
) {
  const start = Math.max(0, Math.floor(startSeconds));
  const existing = persistentPlayer;
  if (existing) {
    if (existing.releaseTimer !== null) window.clearTimeout(existing.releaseTimer);
    existing.releaseTimer = null;
    existing.events = events;
    if (existing.player) {
      if (existing.videoId !== videoId) existing.player.loadVideoById(videoId, start);
      existing.videoId = videoId;
      events.onReady({ target: existing.player });
    }
    existing.videoId = videoId;
    return existing.frame;
  }

  const frame = document.createElement("div");
  frame.style.cssText = "position:absolute;z-index:0;overflow:hidden;border-radius:9px;visibility:hidden;";
  const host = document.createElement("div");
  frame.append(host);
  document.body.append(frame);
  const created: PersistentPlayer = { frame, player: null, videoId, events, releaseTimer: null };
  persistentPlayer = created;

  new api.Player(host, {
    videoId,
    width: "100%",
    height: "100%",
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      origin: window.location.origin,
      start,
    },
    events: {
      onReady: (event) => {
        if (isYouTubePlayer(event.target)) created.player = event.target;
        created.events?.onReady(event);
      },
      onStateChange: (event) => created.events?.onStateChange(event),
    },
  });
  return frame;
}

/** Hides the player; keeps it playing briefly when the next concert page will adopt it. */
export function releasePersistentYouTubePlayer(handOff: boolean) {
  const current = persistentPlayer;
  if (!current) return;
  current.events = null;
  current.frame.style.visibility = "hidden";
  const destroy = () => {
    if (persistentPlayer !== current) return;
    persistentPlayer = null;
    current.player?.destroy();
    current.frame.remove();
  };
  // ponytail: 30s hand-off window; an autoplay navigation that never lands stops the audio after that.
  if (handOff) current.releaseTimer = window.setTimeout(destroy, 30_000);
  else destroy();
}
