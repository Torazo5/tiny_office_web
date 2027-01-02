"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ListPlus } from "lucide-react";
import { addPlaylistSong, addPlaylistVideo } from "@/app/playlist/actions";
import { trackEvent } from "@/components/analytics";
import type { PlaylistSummary } from "@/lib/types";

type PlaylistItem =
  | { kind: "video"; performanceVideoId: string }
  | { kind: "song"; performanceVideoId: string; songIndex: number };

/** Below the button, never above it: on a concert page that could cover the video. */
function revealMenu(menu: HTMLDivElement | null) {
  if (!menu) return;
  const { left, right } = menu.getBoundingClientRect();
  menu.style.marginLeft = `${Math.min(0, document.documentElement.clientWidth - 12 - right) + Math.max(0, 12 - left)}px`;
  menu.scrollIntoView({ block: "nearest" });
}

export function AddToPlaylistButton({
  item,
  playlists,
  isSignedIn,
  returnPath = "/",
  isIcon = false,
}: {
  item: PlaylistItem;
  /** Null while the listener's playlists are still loading. */
  playlists: PlaylistSummary[] | null;
  isSignedIn: boolean;
  returnPath?: string;
  /** For the end of a row in a list. */
  isIcon?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [pendingPlaylistId, setPendingPlaylistId] = useState<string | null>(null);
  const [addedPlaylistIds, setAddedPlaylistIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const close = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [isOpen]);
  const isSong = item.kind === "song";
  const playlistLabel = isSong ? "Song playlists" : "Video playlists";
  const label = isIcon ? <ListPlus aria-hidden size={21} /> : <><ListPlus aria-hidden size={19} />Add to playlist</>;
  const buttonClass = isIcon
    ? "flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-foreground/10"
    : "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-foreground/10 px-4 text-[17px] font-semibold transition-colors hover:bg-foreground/20";

  if (!isSignedIn) {
    return (
      <Link
        href={{ pathname: "/login", query: { next: returnPath } }}
        prefetch={false}
        className={buttonClass}
        aria-label={isIcon ? "Add this song to a playlist" : undefined}
        title={isIcon ? "Add to playlist" : undefined}
      >
        {label}
      </Link>
    );
  }

  async function handleAdd(playlistId: string) {
    setPendingPlaylistId(playlistId);
    setError(null);
    const result = item.kind === "song"
      ? await addPlaylistSong({
          playlistId,
          performanceVideoId: item.performanceVideoId,
          songIndex: item.songIndex,
        })
      : await addPlaylistVideo({ playlistId, performanceVideoId: item.performanceVideoId });

    if (result?.error) {
      setError(result.error);
    } else {
      setAddedPlaylistIds((current) => new Set(current).add(playlistId));
      trackEvent({
        eventName: "item_added_to_playlist",
        source: item.kind === "song" ? "song_playlist_menu" : "video_playlist_menu",
        performanceVideoId: item.performanceVideoId,
        songIndex: item.kind === "song" ? item.songIndex : undefined,
      });
    }
    setPendingPlaylistId(null);
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        setIsOpen(false);
        rootRef.current?.querySelector("button")?.focus();
      }}
    >
      <button
        type="button"
        onClick={() => {
          setIsOpen((open) => !open);
          setError(null);
        }}
        aria-expanded={isOpen}
        className={buttonClass}
        aria-label={isIcon ? "Add this song to a playlist" : undefined}
        title={isIcon ? "Add to playlist" : undefined}
      >
        {label}
      </button>

      {isOpen && (
        <div
          ref={revealMenu}
          className={`absolute top-full z-20 mt-1.5 w-[min(18rem,calc(100vw-2rem))] scroll-mb-4 rounded-xl bg-popover p-2 text-popover-foreground shadow-[0_18px_50px_#0009] ${isIcon ? "right-0" : "left-0"}`}>
          <div className="px-3 py-1.5 text-[15px] font-semibold text-muted-foreground">
            {playlistLabel}
          </div>
          {playlists === null ? (
            <p className="px-3 py-2 text-[15px] text-muted-foreground" role="status">Loading your playlists…</p>
          ) : playlists.length === 0 ? (
            <div className="px-3 py-2">
              <p className="text-[15px] text-muted-foreground">
                Create a {isSong ? "song" : "video"} playlist first.
              </p>
              <Link
                href="/playlists"
                className="mt-2 inline-block text-[15px] font-medium text-primary underline underline-offset-4 hover:text-foreground"
                onClick={() => setIsOpen(false)}
              >
                Open playlists
              </Link>
            </div>
          ) : (
            <div className="flex max-h-52 flex-col overflow-y-auto">
              {playlists.map((playlist) => {
                const isAdded = addedPlaylistIds.has(playlist.id);
                return (
                  <button
                    key={playlist.id}
                    type="button"
                    onClick={() => void handleAdd(playlist.id)}
                    disabled={isAdded || pendingPlaylistId !== null}
                    className="flex items-center justify-between gap-3 min-h-11 rounded-lg px-3 text-left text-[17px] font-semibold transition-colors hover:bg-foreground/10 disabled:cursor-default disabled:opacity-60"
                  >
                    <span className="min-w-0 truncate">{playlist.name}</span>
                    <span className="shrink-0 text-[14px] text-muted-foreground">
                      {pendingPlaylistId === playlist.id ? "Adding…" : isAdded ? "Added" : "Add"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {error && <p className="px-2 pb-1 pt-2 text-[14px] text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
