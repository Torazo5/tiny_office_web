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
  zIndex: number;
};

const STEPS = 30;
/** The player bar is at 80. */
export const UNDER_PLAYER = 70;
/** Above the page, but under a video that sits on it. */
export const ON_PAGE = 0;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function prefersStillness() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function recordPicture(videoId: string, size: "mqdefault" | "hqdefault" | "sddefault") {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${size}.jpg`;
}

/** Returns the animation, or null when nothing should move. */
export function flyRecord({ videoId, from, to, focus = 50, lift = 0, duration = 460, zIndex }: Flight): Animation | null {
  if (prefersStillness() || from.width < 1 || to.width < 1) return null;
  const frame = document.createElement("div");
  frame.className = "record-flight";
  frame.setAttribute("aria-hidden", "true");
  // Drawn at the larger size, so it is never blurry from scaling up.
  const width = Math.max(from.width, to.width);
  const height = Math.max(from.height, to.height);
  Object.assign(frame.style, { width: `${width}px`, height: `${height}px`, zIndex: String(zIndex), borderRadius: "5px" });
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
    const k = ease(t);
    const mix = (a: number, b: number) => a + (b - a) * k;
    const scaleX = mix(from.width, to.width) / width;
    const scaleY = mix(from.height, to.height) / height;
    const even = Math.max(scaleX, scaleY);
    outerFrames.push({
      transform: `translate3d(${mix(from.left, to.left)}px, ${mix(from.top, to.top) - Math.sin(Math.PI * t ** 0.6) * lift}px, 0) scale(${scaleX}, ${scaleY})`,
    });
    innerFrames.push({ transform: `scale(${even / scaleX}, ${even / scaleY})` });
  }
  document.body.append(frame);
  inner.animate(innerFrames, { duration, fill: "both" });
  const animation = frame.animate(outerFrames, { duration, fill: "both" });
  animation.finished.catch(() => undefined).then(() => frame.remove());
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
export function landRecord(videoId: string, to: Box, focus?: number) {
  const flight = departing;
  departing = null;
  if (!flight || flight.videoId !== videoId || performance.now() - flight.at > PATIENCE_MS) return null;
  return flyRecord({ videoId, from: flight.from, to, focus: focus ?? flight.focus, duration: 380, zIndex: ON_PAGE });
}

/** The crate asks this first: coming back from a concert, its record should be in front. */
export function departingVideoId() {
  return departing && performance.now() - departing.at < PATIENCE_MS ? departing.videoId : null;
}
