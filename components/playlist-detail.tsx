"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addPlaylistSong,
  addPlaylistVideo,
  removePlaylistTrack,
} from "@/app/playlist/actions";
import { PlaylistPlayer } from "@/components/playlist-player";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { formatTime } from "@/lib/format";
import type {
  Playlist,
  PlaylistSongOption,
  PlaylistTrack,
  PlaylistVideoOption,
} from "@/lib/types";
import type { PlaybackSettings } from "@/lib/playback-settings";

function songKey(videoId: string, songIndex: number) {
  return `song:${videoId}:${songIndex}`;
}

function videoKey(videoId: string) {
  return `video:${videoId}`;
}

function trackKey(track: PlaylistTrack) {
  return track.songIndex === null
    ? videoKey(track.performanceVideoId)
    : songKey(track.performanceVideoId, track.songIndex);
}

export function PlaylistDetail({
  playlist,
  songCatalog,
  videoCatalog,
  canManage,
  isSignedIn,
  initialPlaybackSettings,
}: {
  playlist: Playlist;
  songCatalog: PlaylistSongOption[];
  videoCatalog: PlaylistVideoOption[];
  canManage: boolean;
  isSignedIn: boolean;
  initialPlaybackSettings: PlaybackSettings;
}) {
  const router = useRouter();
  const [tracks, setTracks] = useState(playlist.tracks);
  const [isAddItemsOpen, setIsAddItemsOpen] = useState(false);
  const [selectedTrackIndex, setSelectedTrackIndex] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalSeconds = tracks.reduce((sum, track) => sum + track.duration, 0);
  const existingKeys = useMemo(() => new Set(tracks.map(trackKey)), [tracks]);
  const filteredSongs = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return songCatalog;
    return songCatalog.filter((song) =>
      `${song.title} ${song.artist} ${song.performanceLabel}`.toLowerCase().includes(query),
    );
  }, [search, songCatalog]);
  const filteredVideos = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return videoCatalog;
    return videoCatalog.filter((video) =>
      `${video.title} ${video.artist} ${video.performanceLabel}`.toLowerCase().includes(query),
    );
  }, [search, videoCatalog]);

  function nextPosition(current: PlaylistTrack[]) {
    return Math.max(0, ...current.map((track) => track.position)) + 1;
  }

  async function handleAddSong(song: PlaylistSongOption) {
    const key = songKey(song.performanceVideoId, song.songIndex);
    if (existingKeys.has(key)) return;

    setPendingKey(key);
    setError(null);
    const result = await addPlaylistSong({
      playlistId: playlist.id,
      performanceVideoId: song.performanceVideoId,
      songIndex: song.songIndex,
    });

    if (result?.error) {
      setError(result.error);
    } else {
      setTracks((current) => [
        ...current,
        {
          ...song,
          index: current.length + 1,
          position: nextPosition(current),
          songClips: [],
        },
      ]);
      router.refresh();
    }
    setPendingKey(null);
  }

  async function handleAddVideo(video: PlaylistVideoOption) {
    const key = videoKey(video.performanceVideoId);
    if (existingKeys.has(key)) return;

    setPendingKey(key);
    setError(null);
    const result = await addPlaylistVideo({
      playlistId: playlist.id,
      performanceVideoId: video.performanceVideoId,
    });

    if (result?.error) {
      setError(result.error);
    } else {
      const firstPlayableSong = video.songClips.find((clip) => clip.clipEnd > clip.clipStart);
      setTracks((current) => [
        ...current,
        {
          ...video,
          index: current.length + 1,
          position: nextPosition(current),
          songIndex: null,
          clipStart: firstPlayableSong?.clipStart ?? 0,
          clipEnd: video.duration,
          songClips: video.songClips,
        },
      ]);
      router.refresh();
    }
    setPendingKey(null);
  }

  async function handleRemove(track: PlaylistTrack) {
    setPendingKey(trackKey(track));
    setError(null);
    const result = await removePlaylistTrack({
      playlistId: playlist.id,
      position: track.position,
    });

    if (result?.error) {
      setError(result.error);
    } else {
      setTracks((current) =>
        current
          .filter((item) => item.position !== track.position)
          .map((item, index) => ({ ...item, index: index + 1 })),
      );
      router.refresh();
    }
    setPendingKey(null);
  }

  function selectTrack(index: number) {
    setSelectedTrackIndex(index);
  }

  const isSongPlaylist = playlist.type === "songs";
  const itemLabel = isSongPlaylist ? "songs" : "videos";
  const filteredItems = isSongPlaylist ? filteredSongs : filteredVideos;

  return (
    <main className="px-4 pt-6 pb-16 md:px-6 xl:px-10">
      {tracks.length > 0 && (
        <PlaylistPlayer
          tracks={tracks}
          playlistType={playlist.type}
          selectedIndex={selectedTrackIndex}
          onSelectionConsumed={() => setSelectedTrackIndex(null)}
          initialPlaybackSettings={initialPlaybackSettings}
          isSignedIn={isSignedIn}
        />
      )}

      <div className="mb-7 flex flex-col items-start gap-6 sm:flex-row sm:items-end">
        <YouTubeThumbnail
          videoId={tracks[0]?.performanceVideoId}
          alt={`${playlist.name} playlist`}
          className="aspect-[4/3] w-48 shrink-0 rounded-[5px] shadow-[0_6px_12px_#0005] sm:w-[240px]"
          sizes="240px"
        />
        <div>
          <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px] mb-3 [overflow-wrap:anywhere]">{playlist.name}</h1>
          <p className="mb-4 text-[17px] text-muted-foreground">
            {isSongPlaylist ? "Song playlist" : "Video playlist"} by {playlist.owner} · {tracks.length} {tracks.length === 1 ? itemLabel.slice(0, -1) : itemLabel} · {Math.round(totalSeconds / 60)} min
          </p>
          <div className="flex items-center gap-3.5">
            {canManage ? (
              <button
                type="button"
                onClick={() => {
                  setIsAddItemsOpen((open) => !open);
                  setError(null);
                }}
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground/10 px-4 text-[17px] font-semibold transition-colors hover:bg-foreground/20"
              >
                {isAddItemsOpen ? `Done adding ${itemLabel}` : `+ Add ${itemLabel}`}
              </button>
            ) : isSignedIn ? (
              <span className="text-[16px] font-medium text-muted-foreground">Read-only playlist</span>
            ) : (
              <Link href="/login" className="text-[16px] font-medium text-muted-foreground hover:text-foreground">
                Sign in to add {itemLabel}
              </Link>
            )}
          </div>
        </div>
      </div>

      {isAddItemsOpen && canManage && (
        <section className="mb-6 rounded-xl bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-[25px] leading-tight font-extrabold">Add {itemLabel}</h2>
              <p className="mt-1 text-[15px] text-muted-foreground">
                Search every concert and add {isSongPlaylist ? "song clips" : "full performances"} one at a time.
              </p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={isSongPlaylist ? "Search songs or artists" : "Search artists or videos"}
              className="w-full rounded-lg border border-input bg-secondary h-11 px-3 text-[17px] text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary sm:max-w-[260px]"
            />
          </div>
          <div className="max-h-[390px] overflow-y-auto rounded-lg bg-background/50">
            {filteredItems.length === 0 ? (
              <p className="px-4 py-8 text-center text-[16px] text-muted-foreground">No {itemLabel} match that search.</p>
            ) : isSongPlaylist ? (
              filteredSongs.map((song) => {
                const key = songKey(song.performanceVideoId, song.songIndex);
                const isAdded = existingKeys.has(key);
                return (
                  <div key={key} className="flex items-center gap-3 border-b border-border px-3 py-3 last:border-b-0 sm:px-4">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[18px] font-semibold tracking-[-0.015em]">{song.title}</div>
                      <div className="truncate text-[15px] text-muted-foreground">{song.artist} · {song.performanceLabel}</div>
                    </div>
                    <span className="hidden shrink-0 font-mono text-[15px] text-muted-foreground sm:inline">{formatTime(song.duration)}</span>
                    <button
                      type="button"
                      onClick={() => void handleAddSong(song)}
                      disabled={isAdded || pendingKey !== null}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20 shrink-0 disabled:cursor-default disabled:opacity-60"
                    >
                      {pendingKey === key ? "Adding…" : isAdded ? "Added" : "Add"}
                    </button>
                  </div>
                );
              })
            ) : (
              filteredVideos.map((video) => {
                const key = videoKey(video.performanceVideoId);
                const isAdded = existingKeys.has(key);
                return (
                  <div key={key} className="flex items-center gap-3 border-b border-border px-3 py-3 last:border-b-0 sm:px-4">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[18px] font-semibold tracking-[-0.015em]">{video.title}</div>
                      <div className="truncate text-[15px] text-muted-foreground">{video.performanceLabel}</div>
                    </div>
                    <span className="hidden shrink-0 font-mono text-[15px] text-muted-foreground sm:inline">{formatTime(video.duration)}</span>
                    <button
                      type="button"
                      onClick={() => void handleAddVideo(video)}
                      disabled={isAdded || pendingKey !== null}
                      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20 shrink-0 disabled:cursor-default disabled:opacity-60"
                    >
                      {pendingKey === key ? "Adding…" : isAdded ? "Added" : "Add"}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {error && (
        <p className="mb-4 rounded-lg bg-destructive/15 px-4 py-3 text-[16px] text-destructive">{error}</p>
      )}

      <div
        className={canManage
          ? "grid grid-cols-[28px_minmax(0,1fr)_64px_auto] items-center border-b border-border px-3.5 py-2 text-[15px] font-semibold text-muted-foreground sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.1fr)_70px_72px]"
          : "grid grid-cols-[28px_minmax(0,1fr)_64px] items-center border-b border-border px-3.5 py-2 text-[15px] font-semibold text-muted-foreground sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.1fr)_70px]"}
      >
        <div>#</div>
        <div>{isSongPlaylist ? "Title" : "Performance"}</div>
        <div className="hidden sm:block">{isSongPlaylist ? "From performance" : "Format"}</div>
        <div className="text-right">Time</div>
        {canManage && <div />}
      </div>

      {tracks.length === 0 ? (
        <div className="rounded-xl bg-card px-6 py-16 text-center">
          <p className="text-[25px] font-extrabold tracking-[-0.03em]">This playlist is empty</p>
          <p className="mt-1 text-[16px] text-muted-foreground">
            {canManage ? `Open Add ${itemLabel} to start building it.` : `The owner has not added any ${itemLabel} yet.`}
          </p>
        </div>
      ) : (
        tracks.map((track, index) => {
          const key = trackKey(track);
          return (
            <div
              key={`${track.position}-${key}`}
              role="button"
              tabIndex={0}
              onClick={() => selectTrack(index)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  selectTrack(index);
                }
              }}
              className={canManage
                ? "grid grid-cols-[28px_minmax(0,1fr)_64px_auto] cursor-pointer items-center rounded-lg px-3.5 py-2.5 transition-colors hover:bg-foreground/8 focus-visible:-outline-offset-3 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.1fr)_70px_72px]"
                : "grid grid-cols-[28px_minmax(0,1fr)_64px] cursor-pointer items-center rounded-lg px-3.5 py-2.5 transition-colors hover:bg-foreground/8 focus-visible:-outline-offset-3 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.1fr)_70px]"}
            >
              <div className="font-mono text-[15px] text-muted-foreground">{track.index}</div>
              <div className="min-w-0">
                <div className="truncate text-[19px] font-semibold tracking-[-0.02em]">{track.title}</div>
                <div className="truncate text-[15px] text-muted-foreground">{isSongPlaylist ? track.artist : "Full performance"}</div>
              </div>
              <div className="hidden truncate text-[15px] text-muted-foreground sm:block">{isSongPlaylist ? track.performanceLabel : "Full video"}</div>
              <div className="font-mono text-[15px] text-muted-foreground text-right">{formatTime(track.duration)}</div>
              {canManage && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleRemove(track);
                  }}
                  disabled={pendingKey !== null}
                  className="ml-2 min-h-11 justify-self-end rounded-lg px-2 text-[15px] font-semibold text-muted-foreground transition-colors hover:text-destructive disabled:cursor-wait disabled:opacity-60"
                >
                  {pendingKey === key ? "Removing…" : "Remove"}
                </button>
              )}
            </div>
          );
        })
      )}
    </main>
  );
}
