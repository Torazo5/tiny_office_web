"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { RecordPicture } from "@/components/record-picture";
import { departingVideoId, landRecord, ON_PAGE } from "@/lib/record-flight";

/**
 * Stands where the video will be while a concert page loads, so a record
 * leaving the crate can land at once instead of waiting for the page.
 */
export function ArrivingRecord() {
  const [videoId] = useState(departingVideoId);
  const [hasLanded, setHasLanded] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!videoId || !slotRef.current) return;
    const flight = landRecord(videoId, slotRef.current.getBoundingClientRect(), { zIndex: ON_PAGE });
    let isCurrent = true;
    (flight?.finished ?? Promise.resolve()).catch(() => undefined).then(() => { if (isCurrent) setHasLanded(true); });
    return () => { isCurrent = false; };
  }, [videoId]);

  return (
    <div ref={slotRef} className="relative aspect-video min-h-[200px] overflow-hidden rounded-[10px] bg-secondary max-sm:-mx-4 max-sm:rounded-none">
      {videoId && hasLanded && <RecordPicture videoId={videoId} />}
    </div>
  );
}
