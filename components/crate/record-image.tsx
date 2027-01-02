"use client";

import { useState } from "react";
import { recordPicture } from "@/lib/record-flight";

/**
 * A concert's picture, cropped around the faces. YouTube's larger sizes carry
 * black bars above and below a 16:9 picture, so the image is always laid out
 * as 16:9 and moved sideways inside its frame, never cropped as 4:3.
 */
export function RecordImage({ videoId, focus, sizes }: { videoId: string; focus: number; sizes: string }) {
  const [isSmall, setIsSmall] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- YouTube serves ready-made sizes; see youtube-thumbnail.tsx
    <img
      alt=""
      draggable={false}
      loading="lazy"
      decoding="async"
      src={recordPicture(videoId, "mqdefault")}
      srcSet={isSmall ? undefined : `${recordPicture(videoId, "mqdefault")} 320w, ${recordPicture(videoId, "hqdefault")} 480w`}
      sizes={sizes}
      onError={() => setIsSmall(true)}
      className="record-image"
      style={{ "--focus": focus } as React.CSSProperties}
    />
  );
}
