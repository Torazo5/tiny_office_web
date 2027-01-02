"use client";

import Link from "next/link";
import { memo } from "react";
import { ArrowRight, Pause, Play, Star } from "lucide-react";
import { songCount, type CrateRecord } from "@/lib/crate";
import { formatClipDuration } from "@/lib/format";
import { useConcertPlayback } from "@/lib/site-playback";

/** The songs of the front record. On a phone it is a strip that opens over the crate. */
export const SongPanel = memo(function SongPanel({ record, isOpen, onOpenChange, onPlay, onOpenConcert }: {
  record: CrateRecord | undefined;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onPlay: (song?: number) => void;
  onOpenConcert: () => void;
}) {
  const videoId = record?.videoId;
  const isCurrent = useConcertPlayback((state) => state.isStarted && state.concert?.videoId === videoId);
  const isPlaying = useConcertPlayback((state) => state.isPlaying) && isCurrent;
  const currentSong = useConcertPlayback((state) => {
    if (!state.isStarted || !state.concert || state.concert.videoId !== videoId) return -1;
    return state.concert.songs.find((song) => state.time >= song.clipStart && state.time < song.clipEnd)?.index ?? -1;
  });
  const count = record ? songCount(record) : "";

  return (
    <aside className="song-panel" data-open={isOpen} data-stands-on-bar aria-label="Songs on this record">
      <button type="button" className="song-strip" aria-expanded={isOpen} onClick={() => onOpenChange(!isOpen)}>
        <b>{isOpen ? "Back to the crate" : record?.artist}</b>
        <span>{isOpen ? "Close" : count}</span>
      </button>
      {record && (
        <div key={record.videoId} className="song-sheet">
          <div className="song-head">
            <h2>{record.artist}</h2>
            <button type="button" className="song-play" aria-label={`${isPlaying ? "Pause" : "Play"} ${record.artist}`} onClick={() => onPlay()}>
              {isPlaying ? <Pause aria-hidden size={25} className="fill-current" /> : <Play aria-hidden size={25} className="ml-1 fill-current" />}
            </button>
          </div>
          <div className="song-scroll">
            <ol>
              {record.songs.map((song, position) => (
                <li key={song.index}>
                  <button type="button" aria-current={song.index === currentSong ? "true" : undefined} onClick={() => onPlay(position)}>
                    <span>{song.title}</span>
                    <time>{formatClipDuration(song.clipStart, song.clipEnd)}</time>
                  </button>
                </li>
              ))}
            </ol>
            {record.songs.length === 0 && <p className="song-none">The songs of this concert are not listed yet. You can still play it.</p>}
            <div className="song-more">
              <Link href={`/video/${record.videoId}`} onClick={onOpenConcert} title="Ratings, reviews, playlists and playback settings">
                Concert page <ArrowRight aria-hidden size={18} strokeWidth={2.4} />
              </Link>
              {record.rating !== null && (
                <span><Star aria-hidden size={16} className="fill-primary text-primary" /> {record.rating.toFixed(1)} from {record.ratingCount}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});
