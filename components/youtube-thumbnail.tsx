"use client";

import { useState } from "react";
import { PlaceholderThumb } from "@/components/placeholder-thumb";
import { cn } from "@/lib/utils";

/**
 * YouTube already serves ready-made sizes, so the browser picks one and no
 * image optimizer (billed per image on Vercel) is involved. The 320px file is
 * about half the weight of the 480px one, which stays for sharper screens.
 */
function thumbnailUrl(videoId: string, size: "mqdefault" | "hqdefault") {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${size}.jpg`;
}

export function YouTubeThumbnail({
  videoId,
  alt,
  className,
  sizes = "(max-width: 768px) 100vw, 33vw",
  isPriority = false,
}: {
  videoId?: string | null;
  alt: string;
  className?: string;
  sizes?: string;
  isPriority?: boolean;
}) {
  const [hasError, setHasError] = useState(false);

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {videoId && !hasError ? (
        // eslint-disable-next-line @next/next/no-img-element -- see thumbnailUrl
        <img
          src={thumbnailUrl(videoId, "hqdefault")}
          srcSet={`${thumbnailUrl(videoId, "mqdefault")} 320w, ${thumbnailUrl(videoId, "hqdefault")} 480w`}
          sizes={sizes}
          alt={alt}
          loading={isPriority ? "eager" : "lazy"}
          fetchPriority={isPriority ? "high" : undefined}
          decoding="async"
          onError={() => setHasError(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <PlaceholderThumb label="NO IMAGE" className="h-full w-full" />
      )}
    </div>
  );
}
