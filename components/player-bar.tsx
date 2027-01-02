"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { PlayerTimeline } from "@/components/player-timeline";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { canMove, playingTarget, type PlayableConcert } from "@/lib/concert-playback";
import { formatTime } from "@/lib/format";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";

/** Room the bar needs on a concert page, where the video is not in it. */
const SLIM_BAR_HEIGHT = 130;
const LEAVE_MS = 300;
/** Asks the crate, when it is on screen, to bring a concert to the front. */
export const FIND_IN_CRATE_EVENT = "tiny-office:find-in-crate";

type Placement = { video: "page" | "bar"; isBarHidden: boolean };

/**
 * Puts the video over the concert page's slot while most of that is on screen,
 * and in the bar otherwise. Only CSS changes, so playback never notices.
 */
function useVideoPlacement(): Placement {
  const frame = useConcertPlayback((state) => state.frame);
  const slot = useConcertPlayback((state) => state.slot);
  const isStarted = useConcertPlayback((state) => state.isStarted);
  const isPageCovered = useConcertPlayback((state) => state.isPageCovered);
  const [placement, setPlacement] = useState<Placement>({ video: "bar", isBarHidden: false });

  useLayoutEffect(() => {
    const place = () => {
      const rect = slot?.getBoundingClientRect();
      const visibleHeight = rect ? Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0) : 0;
      // A dialog must not cover the video: a playing one goes to the bar, a waiting one steps aside.
      const isOnPage = Boolean(rect && !isPageCovered && (!isStarted || visibleHeight >= rect.height / 2));
      concertPlayback.placeFrame(rect && isOnPage ? rect : isStarted ? "bar" : "away");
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
  }, [frame, isPageCovered, isStarted, slot]);

  return placement;
}

/** When autoplay moves on, the finished concert's own page follows it. Other pages stay put, and a random queue never moves the visitor. */
function useFollowAutoplay() {
  const router = useRouter();
  const pathname = usePathname();
  const nextVideoId = useConcertPlayback((state) => state.isQueuePlaying ? null : state.nextConcert?.videoId ?? null);
  const isOnConcertPage = useConcertPlayback((state) => state.concert !== null && pathname === `/video/${state.concert.videoId}`);

  useEffect(() => {
    if (nextVideoId && isOnConcertPage) router.prefetch(`/video/${nextVideoId}`);
  }, [isOnConcertPage, nextVideoId, router]);

  useEffect(() => concertPlayback.onAdvance((previous, next) => {
    if (pathname === `/video/${previous.videoId}`) router.push(`/video/${next.videoId}`);
  }), [pathname, router]);
}

/** Keeps the concert playing, and visible, on every page. Lives in the root layout. */
export function PlayerBar() {
  const concert = useConcertPlayback((state) => state.isStarted ? state.concert : null);
  const isHydrated = useConcertPlayback((state) => state.isHydrated);
  const { video, isBarHidden } = useVideoPlacement();
  const isShown = concert !== null && !isBarHidden;
  /** The bar that was just closed, while it slides away. */
  const [leaving, setLeaving] = useState<PlayableConcert | null>(null);
  const [arrives, setArrives] = useState(false);

  useFollowAutoplay();

  useEffect(() => {
    let previous = concertPlayback.getState();
    let timer: number | undefined;
    const unsubscribe = concertPlayback.subscribe(() => {
      const state = concertPlayback.getState();
      if (previous.isStarted && !state.isStarted && !state.concert && !previous.slot) {
        setLeaving(previous.concert);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setLeaving(null), LEAVE_MS);
      } else if (!previous.isStarted && state.isStarted) {
        window.clearTimeout(timer);
        setLeaving(null);
        // Brought back after a refresh it is simply there; otherwise it slides in.
        setArrives(document.documentElement.dataset.bar === undefined);
      }
      previous = state;
    });
    concertPlayback.hydrate();
    const save = () => concertPlayback.save();
    window.addEventListener("pagehide", save);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  // Makes room for the bar: the page, the crate and dialogs all follow this. See globals.css.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (isShown) root.dataset.bar = video === "bar" ? "video" : "slim";
    else if (isHydrated) delete root.dataset.bar;
  }, [isHydrated, isShown, video]);

  if (isShown) return <Bar concert={concert} video={video} arrives={arrives} />;
  return leaving && <Bar concert={leaving} video="bar" isLeaving />;
}

function NowPlaying({ concert, video }: { concert: PlayableConcert; video: "page" | "bar" }) {
  const countdown = useConcertPlayback((state) => state.countdown);
  const nextArtist = useConcertPlayback((state) => state.nextConcert?.artist);
  const isBetweenSongs = useConcertPlayback((state) => state.isBetweenSongs);
  const queuedSong = useConcertPlayback((state) => state.isBetweenSongs ? null : playingTarget(state)?.song ?? null);
  const hasFailed = useConcertPlayback((state) => state.problem === "unplayable");
  const songNow = useConcertPlayback((state) => concert.songs.find((item) => state.time >= Math.floor(item.clipStart) && state.time < item.clipEnd));
  const song = isBetweenSongs ? undefined : queuedSong ?? songNow;
  // As text, so the bar only draws again when the clock changes. Rounded like every other clock.
  const clock = useConcertPlayback((state) => formatTime(state.time - (song?.clipStart ?? 0)));
  const textClass = `text-[14.5px] leading-tight font-semibold md:text-[18px] ${video === "page" ? "truncate md:text-[15px]" : "md:truncate short:truncate short:text-[14.5px]"}`;

  if (countdown !== null) {
    return (
      <p role="status" className={textClass}>
        {nextArtist ?? "Next concert"} in {countdown}s{" "}
        <button type="button" onClick={() => concertPlayback.cancelCountdown()} className="min-h-8 px-1 text-primary underline underline-offset-4">
          Cancel
        </button>
      </p>
    );
  }
  if (hasFailed) return <p role="status" className={textClass}>YouTube cannot play this video here.</p>;
  return (
    <p className={`${textClass} font-mono`}>
      {song ? (
        <>
          <span className={video === "bar" ? "max-md:line-clamp-3 short:inline" : ""}>{song.title}</span>{" "}
          <span className="font-medium whitespace-nowrap text-muted-foreground">
            {clock} of {formatTime(song.clipEnd - song.clipStart)}
          </span>
        </>
      ) : (
        <span className="text-muted-foreground">
          {concert.songs.length > 0 && "Between songs, "}{clock} of {formatTime(concert.duration)}
        </span>
      )}
    </p>
  );
}

const roundButtonClass = "flex size-10 shrink-0 items-center justify-center rounded-full transition-[background-color,transform] duration-150 hover:bg-foreground/15 active:scale-90 disabled:opacity-35 disabled:hover:bg-transparent md:size-11 short:size-10";

function Controls({ video }: { video: "page" | "bar" }) {
  const isPlaying = useConcertPlayback((state) => state.isPlaying);
  const hasPrevious = useConcertPlayback((state) => canMove(state, "previous"));
  const hasNext = useConcertPlayback((state) => canMove(state, "next"));
  const isConcertQueued = useConcertPlayback((state) => playingTarget(state)?.item.song === null);
  const autoplay = useConcertPlayback((state) => state.autoplay);
  const unit = isConcertQueued ? "concert" : "song";
  return (
    <div className={`flex items-center [grid-area:controls] md:gap-1.5 md:pr-4 short:justify-center short:gap-2 short:p-0 ${video === "bar" ? "self-end md:self-center" : ""}`}>
      <button type="button" onClick={() => concertPlayback.move("previous")} disabled={!hasPrevious} aria-label={`Previous ${unit}`} title={`Previous ${unit}`} className={`${roundButtonClass} ${video === "bar" ? "max-[359px]:hidden" : ""}`}>
        <SkipBack aria-hidden size={20} className="fill-current" />
      </button>
      <button
        type="button"
        onClick={() => concertPlayback.toggle()}
        aria-label={isPlaying ? "Pause" : "Play"}
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform duration-150 hover:scale-105 active:scale-90 md:size-[50px] short:size-11"
      >
        {isPlaying ? <Pause aria-hidden size={22} className="fill-current" /> : <Play aria-hidden size={22} className="ml-0.5 fill-current" />}
      </button>
      <button type="button" onClick={() => concertPlayback.move("next")} disabled={!hasNext} aria-label={`Next ${unit}`} title={`Next ${unit}`} className={roundButtonClass}>
        <SkipForward aria-hidden size={20} className="fill-current" />
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={autoplay}
        aria-label="Autoplay"
        title={`Autoplay is ${autoplay ? "on" : "off"}`}
        onClick={() => concertPlayback.setPreferences({ autoplay: !autoplay })}
        className={`${roundButtonClass} ${video === "bar" ? "max-md:absolute max-md:top-1.5 max-md:left-[calc(var(--bar-video-width)+2*var(--bar-pad))] short:static" : "max-md:hidden"}`}
      >
        <span aria-hidden className={`relative h-[18px] w-[34px] rounded-full transition-colors duration-150 ${autoplay ? "bg-primary" : "bg-foreground/35"}`}>
          <span className={`absolute -top-px left-0 flex size-5 items-center justify-center rounded-full bg-foreground text-background transition-transform duration-150 ${autoplay ? "translate-x-[14px]" : ""}`}>
            {autoplay ? <Play size={10} className="ml-px fill-current" /> : <Pause size={10} className="fill-current" />}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => concertPlayback.close()}
        aria-label="Stop and close player"
        title="Stop and close player"
        className={`${roundButtonClass} ${video === "bar" ? "max-md:absolute max-md:top-1.5 max-md:right-1.5 short:static" : ""}`}
      >
        <X aria-hidden size={22} strokeWidth={2.6} />
      </button>
    </div>
  );
}

function Bar({ concert, video, arrives = false, isLeaving = false }: {
  concert: PlayableConcert;
  video: "page" | "bar";
  arrives?: boolean;
  isLeaving?: boolean;
}) {
  const pathname = usePathname();
  /** What a press on the timeline would do, while the pointer is over it. */
  const [preview, setPreview] = useState<string | null>(null);
  const isHome = pathname === "/";

  return (
    <section
      aria-label="Player"
      data-video={video}
      data-arrives={arrives}
      data-leaves={isLeaving}
      inert={isLeaving}
      className="player-bar"
    >
      {/* Shows where the video will be. YouTube's player lies over it, not inside it. */}
      {video === "bar" && (
        <div className="h-(--bar-video-height) w-(--bar-video-width) overflow-hidden rounded-[9px] bg-black [grid-area:video]">
          <YouTubeThumbnail key={concert.videoId} videoId={concert.videoId} alt="" className="h-full w-full bg-black" sizes="356px" isPriority />
        </div>
      )}

      <div className={`player-bar-info min-w-0 self-center [grid-area:info] ${video === "bar" ? "max-md:self-start max-md:pt-9 short:self-center short:p-0 short:text-center" : ""}`}>
        <Link
          href={`/video/${concert.videoId}`}
          onClick={(event) => {
            if (!isHome || event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            window.dispatchEvent(new CustomEvent(FIND_IN_CRATE_EVENT, { detail: concert.videoId }));
          }}
          title={isHome ? "Find it in the crate" : "Open the concert page"}
          className={`block font-extrabold tracking-[-0.04em] decoration-2 underline-offset-4 hover:underline ${
            video === "bar" ? "text-[19px] leading-[1.1] max-md:line-clamp-2 md:truncate md:text-[30px] md:leading-[1.2] short:block short:truncate short:text-[19px]" : "truncate text-[18px] leading-tight"
          }`}
        >
          {concert.artist}
        </Link>
        {preview
          ? <p className={`font-semibold text-primary ${video === "bar" ? "line-clamp-3 text-[14.5px] leading-tight md:line-clamp-1 md:text-[18px] short:line-clamp-1 short:text-[14.5px]" : "truncate text-[14.5px] leading-tight md:text-[15px]"}`}>{preview}</p>
          : <NowPlaying concert={concert} video={video} />}
      </div>

      <Controls video={video} />
      <PlayerTimeline concert={concert} onPreview={setPreview} />
    </section>
  );
}
