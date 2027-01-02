"use client";

/**
 * Flies a record's picture from one place to another: out of the crate into the
 * player, or between the crate and a concert page. The picture is never
 * stretched, although its frame changes shape: the frame scales one way and the
 * picture inside scales back. Only transforms and opacity are animated.
 */
export type Box = { left: number; top: number; width: number; height: number };
type Flight = {
  videoId: string;
  from: Box;
  to: Box;
  /** Where the faces are, 0 to 100. The same crop as on the record. */
  focus?: number;
  /** How far it is lifted on the way, in pixels. */
  lift?: number;
  duration?: number;
  /** Off at once and then settling, for a flight that answers a press. */
  isQuick?: boolean;
  /** Melts into what it lands on over the last stretch. */
  isMelting?: boolean;
  /** Nothing is drawn below this line: a record goes in behind the front of the crate. */
  floor?: number;
  zIndex: number;
};

const STEPS = 30;
/** The part of the flight after which a melting picture starts to fade. */
export const MELTS_AT = 0.8;
/** The player bar is at 80. */
export const UNDER_PLAYER = 70;
/** Above the page, but under a video that sits on it. */
export const ON_PAGE = 0;

const easeBoth = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function prefersStillness() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function recordPicture(videoId: string, size: "mqdefault" | "hqdefault" | "sddefault") {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${size}.jpg`;
}

/** Returns the animation, or null when nothing should move. */
export function flyRecord({ videoId, from, to, focus = 50, lift = 0, duration = 460, isQuick = false, isMelting = false, floor, zIndex }: Flight): Animation | null {
  if (prefersStillness() || from.width < 1 || to.width < 1) return null;
  const frame = document.createElement("div");
  frame.className = "record-flight";
  frame.setAttribute("aria-hidden", "true");
  // Drawn at the larger size, so it is never blurry from scaling up.
  const width = Math.max(from.width, to.width);
  const height = Math.max(from.height, to.height);
  Object.assign(frame.style, { width: `${width}px`, height: `${height}px`, borderRadius: "5px" });
  const inner = document.createElement("div");
  const picture = new Image();
  picture.src = recordPicture(videoId, "sddefault");
  // A 16:9 picture that covers the frame, cropped around the faces.
  const pictureWidth = Math.max(width, (height * 16) / 9);
  const pictureHeight = (pictureWidth * 9) / 16;
  Object.assign(picture.style, {
    position: "absolute",
    width: `${pictureWidth}px`,
    height: `${pictureHeight}px`,
    maxWidth: "none",
    left: `${((width - pictureWidth) * focus) / 100}px`,
    top: `${(height - pictureHeight) / 2}px`,
    objectFit: "cover",
  });
  inner.append(picture);
  frame.append(inner);

  const outerFrames: Keyframe[] = [];
  const innerFrames: Keyframe[] = [];
  for (let step = 0; step <= STEPS; step += 1) {
    const t = step / STEPS;
    const k = isQuick ? easeOut(t) : easeBoth(t);
    const mix = (a: number, b: number) => a + (b - a) * k;
    const scaleX = mix(from.width, to.width) / width;
    const scaleY = mix(from.height, to.height) / height;
    const even = Math.max(scaleX, scaleY);
    outerFrames.push({
      transform: `translate3d(${mix(from.left, to.left)}px, ${mix(from.top, to.top) - Math.sin(Math.PI * t ** 0.6) * lift}px, 0) scale(${scaleX}, ${scaleY})`,
    });
    innerFrames.push({ transform: `scale(${even / scaleX}, ${even / scaleY})` });
  }
  const opening = document.createElement("div");
  opening.className = "record-flight-window";
  Object.assign(opening.style, { zIndex: String(zIndex), height: floor === undefined ? "100%" : `${floor}px` });
  opening.append(frame);
  document.body.append(opening);
  if (isMelting) inner.animate([{ opacity: 1 }, { opacity: 1, offset: MELTS_AT }, { opacity: 0 }], { duration, fill: "both" });
  inner.animate(innerFrames, { duration, fill: "both" });
  const animation = frame.animate(outerFrames, { duration, fill: "both" });
  animation.finished.catch(() => undefined).then(() => opening.remove());
  return animation;
}

/** A picture leaving one page for the next. The next page decides where it lands. */
let departing: { videoId: string; from: Box; focus: number; at: number } | null = null;
const PATIENCE_MS = 2500;

export function departRecord(videoId: string, from: Box, focus = 50) {
  const isOnScreen = from.top + from.height > 0 && from.top < window.innerHeight;
  departing = isOnScreen ? { videoId, from, focus, at: performance.now() } : null;
}

/** Call from a layout effect on the page it arrives at. */
export function landRecord(videoId: string, to: Box, { focus, isMelting, floor, zIndex }: Pick<Flight, "focus" | "isMelting" | "floor" | "zIndex">) {
  const flight = departing;
  departing = null;
  if (!flight || flight.videoId !== videoId || performance.now() - flight.at > PATIENCE_MS) return null;
  return flyRecord({ videoId, from: flight.from, to, focus: focus ?? flight.focus, duration: 420, isQuick: true, isMelting, floor, zIndex });
}

/** The concert whose page is open. */
let standing: string | null = null;

/** Lands a record in the place of a concert page's video, and lets it leave from there. Returns what to do on leaving. */
export function standRecord(videoId: string, slot: HTMLElement) {
  landRecord(videoId, slot.getBoundingClientRect(), { zIndex: ON_PAGE });
  standing = videoId;
  return () => {
    departRecord(videoId, slot.getBoundingClientRect());
    standing = null;
  };
}

/** The crate asks this first: coming back from a concert, its record should be in front. */
export function departingVideoId() {
  return standing ?? (departing && performance.now() - departing.at < PATIENCE_MS ? departing.videoId : null);
}
