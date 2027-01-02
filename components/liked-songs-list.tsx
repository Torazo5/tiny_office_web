"use client";

import Link from "next/link";
import { Heart, Play } from "lucide-react";
import { useState } from "react";
import { SongHeartButton } from "@/components/song-heart-button";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { formatClipDuration } from "@/lib/format";
import type { LikedSong } from "@/lib/types";

export function LikedSongsList({ songs }: { songs: LikedSong[] }) {
  const [currentSongs, setCurrentSongs] = useState(songs);

  if (currentSongs.length === 0) {
    return (
      <div className="rounded-xl bg-card px-6 py-16 text-center">
        <Heart aria-hidden className="mx-auto size-8 text-primary/70" />
        <h2 className="text-[25px] leading-tight font-extrabold mt-4">No liked songs yet</h2>
        <p className="mx-auto mt-1 max-w-[420px] text-[16px] leading-relaxed text-muted-foreground">
          Heart a song while it plays in Random pick or from a performance page, and it will show up here.
        </p>
        <Link
          href="/random-pick"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] mt-5 gap-1.5"
        >
          Find a song <Play aria-hidden className="size-3.5 fill-current" />
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {currentSongs.map((song) => (
        <article
          key={`${song.performanceVideoId}:${song.songIndex}`}
          className="-mx-2 flex min-w-0 items-center gap-3 rounded-lg p-2 transition-colors hover:bg-foreground/8 sm:gap-4"
        >
          <Link
            href={`/video/${song.performanceVideoId}?song=${song.songIndex}`}
            className="group flex min-w-0 flex-1 items-center gap-3 sm:gap-4"
          >
            <YouTubeThumbnail
              videoId={song.performanceVideoId}
              alt={`${song.artist} Tiny Desk Concert`}
              className="aspect-[4/3] w-24 shrink-0 rounded-[4px] sm:w-32"
              sizes="(max-width: 640px) 128px, 160px"
            />
            <div className="min-w-0">
              <h2 className="text-[20px] leading-tight font-bold truncate transition-colors group-hover:text-primary">
                {song.title}
              </h2>
              <p className="mt-1 truncate text-[15px] text-muted-foreground">{song.artist}</p>
              <p className="mt-1 truncate text-[14px] text-muted-foreground/75">
                {song.performanceLabel} · Song {song.songIndex} · {formatClipDuration(song.clipStart, song.clipEnd)}
              </p>
            </div>
          </Link>
          <SongHeartButton
            performanceVideoId={song.performanceVideoId}
            songIndex={song.songIndex}
            initialHearted
            initialHeartCount={song.heartCount}
            isSignedIn
            returnPath="/liked-songs"
            onHeartChange={(hearted) => {
              if (!hearted) {
                setCurrentSongs((current) => current.filter((item) => item !== song));
              }
            }}
          />
        </article>
      ))}
    </div>
  );
}
