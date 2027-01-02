"use client";

import { useSongActivity } from "@/components/player-context";
import { SongHeartButton } from "@/components/song-heart-button";
import { formatClipDuration, formatTime } from "@/lib/format";
import type { Song } from "@/lib/types";

/** Click to seek — reseeks the embed (via PlayerProvider) to this song's clip_start. */
export function SongRow({
  song,
  performanceVideoId,
  initialHearted = false,
  initialHeartCount = 0,
  isSignedIn = false,
  children,
}: {
  song: Song;
  performanceVideoId?: string;
  initialHearted?: boolean;
  initialHeartCount?: number;
  isSignedIn?: boolean;
  /** More buttons at the end of the row. */
  children?: React.ReactNode;
}) {
  const { activeSongIndex, setStartAt } = useSongActivity();
  // `suspect` is the persisted boundary decision. An admin can confirm a
  // low-confidence AI boundary after listening, so confidence must not
  // override that explicit decision.
  const confirmed = !song.suspect;
  const active = activeSongIndex === song.index;

  return (
    <div
      data-active={active}
      className="group flex items-center rounded-lg transition-colors hover:bg-foreground/8 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
    >
      <button
        type="button"
        onClick={() => setStartAt(song.clipStart)}
        aria-current={active ? "true" : undefined}
        aria-label={`${song.title}, ${formatTime(song.clipStart)} to ${formatTime(song.clipEnd)}, ${formatClipDuration(song.clipStart, song.clipEnd)} duration${confirmed ? "" : ", times not confirmed"}`}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left focus-visible:-outline-offset-3"
      >
        <span className="w-6 shrink-0 font-mono text-[17px] opacity-70">{song.index}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[20px] leading-tight font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">{song.title}</span>
          <span className="mt-0.5 block font-mono text-[14.5px] opacity-75">
            {formatTime(song.clipStart)} – {formatTime(song.clipEnd)}{!confirmed && " · times not confirmed"}
          </span>
        </span>
        {song.clipEnd > song.clipStart && <span className="shrink-0 font-mono text-[17px]">{formatClipDuration(song.clipStart, song.clipEnd)}</span>}
      </button>
      {performanceVideoId && (
        <SongHeartButton
          performanceVideoId={performanceVideoId}
          songIndex={song.index}
          initialHearted={initialHearted}
          initialHeartCount={initialHeartCount}
          isSignedIn={isSignedIn}
          returnPath={`/video/${performanceVideoId}`}
        />
      )}
      {children}
    </div>
  );
}
