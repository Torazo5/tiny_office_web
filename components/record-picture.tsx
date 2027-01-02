import { recordPicture } from "@/lib/record-flight";

/** A concert's picture in a 16:9 frame, in the size the crate's flying record already loaded. */
export function RecordPicture({ videoId }: { videoId: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- YouTube serves ready-made sizes; see youtube-thumbnail.tsx
    <img src={recordPicture(videoId, "hqdefault")} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
  );
}
