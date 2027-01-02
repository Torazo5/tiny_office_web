"use client";

import Link from "next/link";

export function PlaylistSignInGate({ nextPath }: { nextPath: string }) {
  return (
    <div className="max-w-[620px] pt-6 sm:pt-[8vh]">
      <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">Sign in to view your playlists</h1>
      <p className="mt-5 text-[19px] leading-relaxed text-muted-foreground">
        Playlists are private to your account. Sign in to open this playlist area and manage your saved songs and videos.
      </p>
      <Link
        href={{ pathname: "/login", query: { next: nextPath } }}
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] mt-6"
      >
        Sign in to continue
      </Link>
    </div>
  );
}
