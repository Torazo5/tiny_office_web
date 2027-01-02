"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { createPlaylist, deletePlaylist } from "@/app/playlist/actions";
import { PlaylistSignInGate } from "@/components/playlist-sign-in-gate";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import type { PlaylistSummary } from "@/lib/types";

type PlaylistActionState = { error: string } | null;

function itemLabel(type: "songs" | "videos", count: number) {
  const noun = type === "videos" ? "video" : "song";
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

export function PlaylistLibrary({
  playlists,
  userId,
}: {
  playlists: PlaylistSummary[];
  userId: string | null;
}) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  const router = useRouter();
  const [createState, createAction, isCreating] = useActionState<
    PlaylistActionState,
    FormData
  >(createPlaylist, null);

  if (!userId) {
    return <PlaylistSignInGate nextPath="/playlists" />;
  }

  function handleDelete(playlist: PlaylistSummary) {
    if (!window.confirm(`Delete “${playlist.name}”? This cannot be undone.`)) return;

    setDeleteError(null);
    startDeleting(async () => {
      const result = await deletePlaylist(playlist.id);
      if (result?.error) {
        setDeleteError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-7">
        <div>
          <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">Your playlists</h1>
          <p className="mt-3 text-[18px] text-muted-foreground">
            Keep favorite song clips or full performances in one place.
          </p>
        </div>
        {userId ? (
          <button
            type="button"
            onClick={() => setIsCreateOpen((open) => !open)}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]"
          >
            {isCreateOpen ? "Close" : "+ New playlist"}
          </button>
        ) : (
          <Link
            href={{ pathname: "/login", query: { next: "/playlists" } }}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20"
          >
            Sign in to create
          </Link>
        )}
      </div>

      {isCreateOpen && userId && (
        <form
          action={createAction}
          className="mb-7 flex max-w-[560px] flex-col gap-3 rounded-xl bg-card p-5"
        >
          <div>
            <label htmlFor="playlist-name" className="text-[17px] font-semibold text-foreground">
              Name your playlist
            </label>
            <p className="mt-1 text-[15px] text-muted-foreground">
              Choose songs for clips or videos for full performances.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="playlist-name"
              name="name"
              type="text"
              placeholder="Late Night Sets"
              maxLength={80}
              required
              autoFocus
              className="min-w-0 flex-1 rounded-lg border border-input bg-secondary h-11 px-3 text-[17px] text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary"
            />
            <select
              name="type"
              defaultValue="songs"
              aria-label="Playlist type"
              className="rounded-lg border border-input bg-secondary h-11 px-3 text-[17px] text-foreground outline-none focus:border-primary"
            >
              <option value="songs">Songs</option>
              <option value="videos">Videos</option>
            </select>
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:cursor-wait disabled:opacity-60"
            >
              {isCreating ? "Creating…" : "Create playlist"}
            </button>
          </div>
          {createState?.error && <p className="text-[15px] text-destructive">{createState.error}</p>}
        </form>
      )}

      {deleteError && (
        <p className="mb-5 rounded-lg bg-destructive/15 px-4 py-3 text-[16px] text-destructive">
          {deleteError}
        </p>
      )}

      {playlists.length === 0 ? (
        <div className="rounded-xl bg-card px-6 py-16 text-center">
          <p className="text-[25px] font-extrabold tracking-[-0.03em] text-foreground">No playlists yet</p>
          <p className="mt-2 text-[17px] text-muted-foreground">
            {userId ? "Create your first playlist to start collecting songs." : "Sign in to start collecting songs."}
          </p>
        </div>
      ) : (
        <div
          className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] sm:gap-x-5"
        >
          {playlists.map((playlist) => {
            const isOwner = Boolean(userId && playlist.ownerId === userId);
            return (
              <article key={playlist.id} className="group relative min-w-0">
                <Link href={`/playlist/${playlist.id}`} className="block">
                  <YouTubeThumbnail
                    videoId={playlist.thumbnailVideoId}
                    alt={`${playlist.name} playlist`}
                    className="mb-3 aspect-[4/3] w-full rounded-[5px] shadow-[0_6px_12px_#0005]"
                  />
                  <h2 className="text-[20px] leading-tight font-bold line-clamp-2 [overflow-wrap:anywhere] transition-colors group-hover:text-primary">
                    {playlist.name}
                  </h2>
                  <p className="mt-1 text-[15px] text-muted-foreground">
                    {playlist.type === "songs" ? "Songs" : "Videos"} · {itemLabel(playlist.type, playlist.trackCount)} · by {isOwner ? "You" : playlist.owner}
                  </p>
                </Link>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => handleDelete(playlist)}
                    disabled={isDeleting}
                    className="mt-1 inline-flex min-h-11 items-center rounded-lg text-[15px] font-semibold text-muted-foreground underline-offset-4 hover:text-destructive hover:underline disabled:cursor-wait disabled:opacity-60"
                  >
                    Delete
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
