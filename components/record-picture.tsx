"use client";

import { useEffect, useRef } from "react";
import { loadSharpPicture, needsSharpPicture, recordPicture } from "@/lib/sharp-picture";

/** A concert's picture in a 16:9 frame. It starts with a light picture, then swaps in the large one where that shows. */
export function RecordPicture({ videoId }: { videoId: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let isCurrent = true;
    if (ref.current && needsSharpPicture(ref.current.offsetWidth)) {
      void loadSharpPicture(videoId).then((url) => {
        if (url && isCurrent && ref.current) ref.current.src = url;
      });
    }
    return () => { isCurrent = false; };
  }, [videoId]);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- YouTube serves ready-made sizes; see youtube-thumbnail.tsx
    <img key={videoId} ref={ref} src={recordPicture(videoId, "hqdefault")} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
  );
}
