"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { PlayerTimeline } from "@/components/player-timeline";
import { formatTime } from "@/lib/format";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";
import { findSongNavigationTarget } from "@/lib/song-navigation";

/** Room the bar needs on a concert page, where the video is not in it. */
const SLIM_BAR_HEIGHT = 130;

type Placement = { video: "page" | "bar"; isBarHidden: boolean };

/**
 * Puts the video over the concert page's slot while most of that is on screen,
 * and in the bar otherwise. Only CSS changes, so playback never notices.
 */
function useVideoPlacement(): Placement {
  const frame = useConcertPlayback((state) => state.frame);
  const slot = useConcertPlayback((state) => state.slot);
  const isStarted = useConcertPlayback((state) => state.isStarted);
  const [placement, setPlacement] = useState<Placement>({ video: "bar", isBarHidden: false });

  useLayoutEffect(() => {
    const place = () => {
      const rect = slot?.getBoundingClientRect();
      const visibleHeight = rect ? Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0) : 0;
      const isOnPage = Boolean(rect && (!isStarted || visibleHeight >= rect.height / 2));
      concertPlayback.placeFrame(rect && isOnPage ? rect : null);
      // Nothing may cover the video, so on short screens the bar makes way for it.
      const isBarHidden = Boolean(isOnPage && rect && rect.bottom > window.innerHeight - SLIM_BAR_HEIGHT);
      const video = isOnPage ? "page" : "bar";
      setPlacement((current) => current.video === video && current.isBarHidden === isBarHidden ? current : { video, isBarHidden });
    };
    place();
    if (!slot) return;
    const observer = new ResizeObserver(place);
    observer.observe(slot);
    observer.observe(document.body);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
    };
  }, [frame, isStarted, slot]);

  return placement;
}

/** Keeps the page, the feedback button and dialogs clear of the bar. */
function useBarHeight(barRef: React.RefObject<HTMLElement | null>, isShown: boolean) {
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!isShown || !bar) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--player-bar-height", `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--player-bar-height");
    };
  }, [barRef, isShown]);
}

/** When autoplay moves on, the finished concert's own page follows it. Other pages stay put. */
function useFollowAutoplay() {
  const router = useRouter();
  const pathname = usePathname();
  const nextVideoId = useConcertPlayback((state) => state.nextConcert?.videoId ?? null);
  const isOnConcertPage = useConcertPlayback((state) => state.concert !== null && pathname === `/video/${state.concert.videoId}`);

  useEffect(() => {
    if (nextVideoId && isOnConcertPage) router.prefetch(`/video/${nextVideoId}`);
  }, [isOnConcertPage, nextVideoId, router]);

  useEffect(() => concertPlayback.onAdvance((previous, next) => {
    if (pathname === `/video/${previous.videoId}`) router.push(`/video/${next.videoId}`);
  }), [pathname, router]);
}

const iconButtonClass = "flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-35 disabled:hover:bg-transparent";

/** Keeps the concert playing, and visible, on every page. Lives in the root layout. */
export function PlayerBar() {
  const barRef = useRef<HTMLElement>(null);
  const concert = useConcertPlayback((state) => state.concert);
  const isStarted = useConcertPlayback((state) => state.isStarted);
  const isPlaying = useConcertPlayback((state) => state.isPlaying);
  const time = useConcertPlayback((state) => state.isStarted ? state.time : 0);
  const countdown = useConcertPlayback((state) => state.countdown);
  const nextArtist = useConcertPlayback((state) => state.nextConcert?.artist);
  const { video, isBarHidden } = useVideoPlacement();
  const isShown = isStarted && concert !== null && !isBarHidden;

  useBarHeight(barRef, isShown);
  useFollowAutoplay();

  useEffect(() => {
    concertPlayback.hydrate();
    const save = () => concertPlayback.save();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, []);

  if (!isShown) return null;

  const song = concert.songs.find((item) => time >= item.clipStart && time < item.clipEnd);
  const previousStart = findSongNavigationTarget(concert.songs, time, "previous");
  const nextStart = findSongNavigationTarget(concert.songs, time, "next");

  return (
    <section ref={barRef} aria-label="Player" data-video={video} className="player-bar border-t border-border bg-card">
      {video === "bar" && <div className="h-(--bar-video-height) rounded-[9px] bg-black [grid-area:video]" />}

      <div className={`min-w-0 self-center [grid-area:info] ${video === "bar" ? "pt-7 md:pt-0" : ""}`}>
        <Link
          href={`/video/${concert.videoId}`}
          className={`block truncate font-bold tracking-tight text-foreground hover:text-primary ${video === "bar" ? "text-lg md:text-2xl" : "text-base"}`}
        >
          {concert.artist}
        </Link>
        {countdown !== null ? (
          <p role="status" className="text-[13px] text-muted-foreground">
            {nextArtist ?? "Next concert"} in {countdown}s{" "}
            <button type="button" onClick={() => concertPlayback.cancelCountdown()} className="min-h-8 px-1 font-semibold text-primary hover:underline">
              Cancel
            </button>
          </p>
        ) : song ? (
          <p className={`text-[13px] text-foreground/85 ${video === "bar" ? "md:text-[15px]" : "truncate"}`}>
            <span className={video === "bar" ? "line-clamp-2 md:line-clamp-1" : ""}>{song.title}</span>{" "}
            <span className="font-mono text-[11px] text-muted-foreground md:text-xs">
              {formatTime(time - song.clipStart)} of {formatTime(song.clipEnd - song.clipStart)}
            </span>
          </p>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            {concert.songs.length > 0 && "Between songs "}
            <span className="font-mono text-[11px] md:text-xs">{formatTime(time)} of {formatTime(concert.duration)}</span>
          </p>
        )}
      </div>

      <div className={`flex items-center [grid-area:controls] md:gap-1.5 ${video === "bar" ? "flex-wrap self-end md:self-center" : ""}`}>
        <button
          type="button"
          onClick={() => previousStart !== null && concertPlayback.seek(previousStart)}
          disabled={previousStart === null}
          aria-label="Previous song"
          title="Previous song"
          className={iconButtonClass}
        >
          <SkipBack aria-hidden size={18} />
        </button>
        <button
          type="button"
          onClick={() => concertPlayback.toggle()}
          aria-label={isPlaying ? "Pause" : "Play"}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 md:size-12"
        >
          {isPlaying ? <Pause aria-hidden size={20} className="fill-current" /> : <Play aria-hidden size={20} className="ml-0.5 fill-current" />}
        </button>
        <button
          type="button"
          onClick={() => nextStart !== null && concertPlayback.seek(nextStart)}
          disabled={nextStart === null}
          aria-label="Next song"
          title="Next song"
          className={iconButtonClass}
        >
          <SkipForward aria-hidden size={18} />
        </button>
        <button
          type="button"
          onClick={() => concertPlayback.close()}
          aria-label="Stop and close player"
          title="Stop and close player"
          className={`${iconButtonClass} ${video === "bar" ? "absolute right-1 top-1 md:static" : ""}`}
        >
          <X aria-hidden size={20} />
        </button>
      </div>

      <PlayerTimeline concert={concert} time={time} />
    </section>
  );
}
