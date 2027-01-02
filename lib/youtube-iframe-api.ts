"use client";

export type YouTubePlayer = {
  destroy: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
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
  /** YouTube cannot play this video here. */
  onError?: () => void;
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
    "getDuration",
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
 * Creates a player in its own box in <body>. The player bar and the concert page
 * only move that box around with CSS: re-parenting an iframe reloads the video.
 * The box starts hidden until one of them has placed it.
 */
export function mountYouTubeFrame(api: YouTubeApi, videoId: string, startSeconds: number, events: YouTubePlayerEvents) {
  const frame = document.createElement("div");
  frame.className = "player-frame";
  // Lets the bar slide in first. Nothing plays yet: YouTube still has to load.
  frame.dataset.new = "true";
  const host = document.createElement("div");
  frame.append(host);
  document.body.append(frame);

  let player: YouTubePlayer | null = null;
  new api.Player(host, {
    videoId,
    width: "100%",
    height: "100%",
    playerVars: {
      // The bar and the concert page have their own controls. These are fixed when
      // the iframe is created, so they apply in both places.
      controls: 0,
      fs: 0,
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      origin: window.location.origin,
      start: Math.max(0, Math.floor(startSeconds)),
    },
    events: {
      onReady: (event) => {
        if (!isYouTubePlayer(event.target)) return;
        player = event.target;
        events.onReady(event);
      },
      onStateChange: events.onStateChange,
      onError: events.onError,
    },
  });

  return {
    frame,
    destroy: () => {
      player?.destroy();
      frame.remove();
    },
  };
}
