export function recordPicture(videoId: string, size: "mqdefault" | "hqdefault" | "sddefault" | "maxresdefault") {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${size}.jpg`;
}

/** YouTube's large picture is 1280 wide. The others hold 640 or less. */
const SMALL_PICTURE_WIDTH = 640;
/** When a size is missing, YouTube answers with a grey picture this wide. */
const MISSING_WIDTH = 120;

const ready = new Set<string>();
const pending = new Map<string, Promise<string | null>>();

export function isMissingPicture(image: HTMLImageElement) {
  return image.naturalWidth <= MISSING_WIDTH;
}

/** Whether the smaller picture would be stretched at this width on this screen. */
export function needsSharpPicture(cssWidth: number) {
  return cssWidth * window.devicePixelRatio > SMALL_PICTURE_WIDTH;
}

/** The sharpest picture that can be shown without waiting. */
export function readyPicture(videoId: string) {
  return recordPicture(videoId, ready.has(videoId) ? "maxresdefault" : "sddefault");
}

/** Loads the large picture, so it can then be swapped in without a blank moment. Null when there is none. */
export function loadSharpPicture(videoId: string): Promise<string | null> {
  const known = pending.get(videoId);
  if (known) return known;
  const url = recordPicture(videoId, "maxresdefault");
  const loading = new Promise<string | null>((resolve) => {
    const image = new Image();
    image.onload = () => {
      if (isMissingPicture(image)) return resolve(null);
      ready.add(videoId);
      resolve(url);
    };
    image.onerror = () => {
      // The connection may have failed, so allow another try later.
      if (!image.naturalWidth) pending.delete(videoId);
      resolve(null);
    };
    image.src = url;
  });
  pending.set(videoId, loading);
  return loading;
}
