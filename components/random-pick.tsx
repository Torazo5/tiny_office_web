"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Music2, Play, Shuffle } from "lucide-react";
import { AddToPlaylistButton } from "@/components/add-to-playlist-button";
import { trackEvent } from "@/components/analytics";
import { PlaybackCustomizer } from "@/components/playback-customizer";
import { PlayerControls } from "@/components/player-controls";
import { RecordPicture } from "@/components/record-picture";
import { SongHeartButton } from "@/components/song-heart-button";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { canMove, type PlayableConcert } from "@/lib/concert-playback";
import { formatTime } from "@/lib/format";
import { queueTarget, type PlaybackQueue, type QueueItem, type QueueTarget } from "@/lib/playback-queue";
import type { PlaybackSettings } from "@/lib/playback-settings";
import { randomPickItems, shuffledQueue } from "@/lib/random-pick";
import { clearRecentlyPlayed, parseRecentlyPlayed, readRecentlyPlayed, subscribeToRecentlyPlayed } from "@/lib/recently-played";
import { concertPlayback, useConcertPlayback, useDefaultSettings, warmUpPlayer } from "@/lib/site-playback";
import type { PlaylistSummary } from "@/lib/types";

const RETURN_PATH = "/random-pick";
const UP_NEXT_COUNT = 4;

const buttonClass = "inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-[17px] font-semibold transition-[background-color,transform] duration-150 active:scale-[0.97]";
const quietClass = "bg-foreground/10 hover:bg-foreground/20";
const headingClass = "text-[25px] leading-tight font-extrabold";

type Props = {
  concerts: PlayableConcert[];
  /** Chosen by the server: the pictures on the start screen, and what plays first. */
  firstSong: QueueItem | null;
  firstConcert: QueueItem | null;
  playlists: PlaylistSummary[];
  heartCounts: Record<string, number>;
  heartedSongKeys: string[];
  isSignedIn: boolean;
  defaultSettings: PlaybackSettings;
};

function titleOf({ song, concert }: QueueTarget) {
  return song?.title ?? concert.artist;
}

function detailOf({ song, concert }: QueueTarget) {
  return song ? concert.artist : "Whole concert";
}

function keyOf({ videoId, song }: QueueItem) {
  return `${videoId}:${song ?? "concert"}`;
}

/** Space plays and pauses, and the arrows move through the queue, as long as no control has the keyboard. */
function usePlaybackKeys() {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (!(event.target instanceof Element) || event.target.closest("a, button, input, textarea, select, summary, [role=dialog], [role=slider]")) return;
      if (event.key === " ") concertPlayback.toggle();
      else if (event.key === "ArrowRight") concertPlayback.move("next");
      else if (event.key === "ArrowLeft") concertPlayback.move("previous");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}

/** A song or concert in a list. Pressing it plays it. */
function PickRow({ target, onPlay }: { target: QueueTarget; onPlay: () => void }) {
  return (
    <li>
      <button type="button" onClick={onPlay} aria-label={`Play ${titleOf(target)}, ${detailOf(target)}`} className="group flex w-full min-w-0 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-foreground/8">
        <YouTubeThumbnail videoId={target.concert.videoId} alt="" sizes="80px" className="aspect-[4/3] w-18 shrink-0 rounded-[4px] max-[699px]:short:hidden" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[19px] leading-tight font-semibold tracking-[-0.02em]">{titleOf(target)}</span>
          <span className="mt-0.5 block truncate text-[15px] text-muted-foreground">{detailOf(target)}</span>
        </span>
        <span className="shrink-0 font-mono text-[16px] text-muted-foreground">{formatTime(target.end - (target.song ? target.start : 0))}</span>
      </button>
    </li>
  );
}

function RecentlyPlayed({ concerts, hidden, onPlay }: {
  concerts: Readonly<Record<string, PlayableConcert>>;
  /** What is playing now, which needs no second mention. */
  hidden?: QueueItem;
  onPlay: (item: QueueItem) => void;
}) {
  const saved = useSyncExternalStore(subscribeToRecentlyPlayed, readRecentlyPlayed, () => null);
  const targets = useMemo(() => parseRecentlyPlayed(saved).flatMap(({ videoId, song }) =>
    queueTarget({ kind: "songs", items: [{ videoId, song }], position: 0, concerts, resumeAt: null }) ?? []), [concerts, saved]);
  const shown = targets.filter(({ item }) => !hidden || keyOf(item) !== keyOf(hidden));
  if (shown.length === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="recently-played">
      <div className="flex items-center justify-between gap-4">
        <h2 id="recently-played" className={headingClass}>Recently played</h2>
        <button type="button" onClick={clearRecentlyPlayed} className="min-h-11 rounded-lg px-2 text-[16px] font-semibold text-muted-foreground hover:text-foreground">Clear</button>
      </div>
      <ul className="-mx-2 mt-1">
        {shown.map((target) => <PickRow key={keyOf(target.item)} target={target} onPlay={() => onPlay(target.item)} />)}
      </ul>
    </section>
  );
}

/** A record from the crate with a picture of what it starts with. */
function StartRecord({ label, count, unit, videoId, className, onStart }: {
  label: string;
  count: number;
  unit: string;
  videoId: string | null;
  className: string;
  onStart: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={count === 0}
      aria-label={`Shuffle ${unit}`}
      className="group block w-full overflow-hidden rounded-[6px] text-left shadow-[0_10px_24px_#0006] transition-transform duration-200 hover:-translate-y-1 active:translate-y-0 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
    >
      <span className={`flex h-12 items-center justify-between px-4 ${className}`}>
        <span className="text-[22px] font-extrabold tracking-[-0.03em]">{label}</span>
        <span className="font-mono text-[16px] font-semibold">{count.toLocaleString("en-US")}</span>
      </span>
      <span className="relative block aspect-[16/8] bg-card sm:aspect-video">
        {videoId && <RecordPicture videoId={videoId} />}
        <span className="absolute right-4 bottom-4 flex size-16 items-center justify-center rounded-full bg-cream text-ink shadow-[0_6px_24px_#0009] transition-transform duration-200 group-hover:scale-105">
          <Shuffle aria-hidden size={28} strokeWidth={2.4} />
        </span>
      </span>
    </button>
  );
}

function StartScreen({ concerts, firstSong, firstConcert, onStart }: Pick<Props, "concerts" | "firstSong" | "firstConcert"> & {
  onStart: (kind: PlaybackQueue["kind"], first: QueueItem | null) => void;
}) {
  const waiting = useConcertPlayback((state) => state.queue);
  const songCount = useMemo(() => randomPickItems(concerts, "songs").length, [concerts]);
  const concertCount = useMemo(() => randomPickItems(concerts, "concerts").length, [concerts]);
  const target = waiting && queueTarget(waiting);
  return (
    <>
      <div className="mt-6 grid max-w-[1000px] gap-5 sm:grid-cols-2 sm:gap-7">
        <StartRecord label="Songs" unit="songs" count={songCount} videoId={firstSong?.videoId ?? null} className="bg-[#e6a52d] text-[#1d110a]" onStart={() => onStart("songs", firstSong)} />
        <StartRecord label="Whole concerts" unit="whole concerts" count={concertCount} videoId={firstConcert?.videoId ?? null} className="bg-[#86b9c4] text-[#1d110a]" onStart={() => onStart("concerts", firstConcert)} />
      </div>
      {concertCount === 0 && <p role="status" className="mt-5 text-[18px] text-muted-foreground">There is nothing to pick from right now.</p>}
      {target && (
        <section className="mt-8 max-w-[1000px]" aria-labelledby="continue-queue">
          <h2 id="continue-queue" className={headingClass}>Pick up where you left off</h2>
          <ul className="-mx-2 mt-1"><PickRow target={target} onPlay={() => concertPlayback.resumeQueue()} /></ul>
        </section>
      )}
    </>
  );
}

/** Previous, next, time and volume, for one song or a whole concert. */
function Transport({ target, isSignedIn }: { target: QueueTarget; isSignedIn: boolean }) {
  const { song, start, end } = target;
  const isBetweenSongs = useConcertPlayback((state) => state.isBetweenSongs);
  const time = useConcertPlayback((state) => state.time);
  const isPlaying = useConcertPlayback((state) => state.isPlaying);
  const isReady = useConcertPlayback((state) => state.isReady);
  const volume = useConcertPlayback((state) => state.volume);
  const hasPrevious = useConcertPlayback((state) => canMove(state, "previous"));
  const hasNext = useConcertPlayback((state) => canMove(state, "next"));
  const autoplay = useConcertPlayback((state) => state.autoplay);
  const onlySongs = useConcertPlayback((state) => state.onlySongs);
  const settings = useConcertPlayback((state) => state.settings);
  // In the talk there is no song to show a position in, so it is the whole concert's.
  const isSongShown = song !== null && !isBetweenSongs;
  const rangeStart = isSongShown ? start : 0;
  const rangeEnd = isSongShown ? end : target.concert.duration;
  const unit = song ? "song" : "concert";
  // The very end already belongs to what comes next.
  const seek = (seconds: number, isFinal = true) => concertPlayback.seek(Math.min(Math.max(rangeStart, seconds), Math.max(rangeStart, rangeEnd - 0.5)), isFinal);

  return (
    <PlayerControls
      currentTime={time}
      rangeStart={rangeStart}
      rangeEnd={rangeEnd}
      isPlaying={isPlaying}
      isReady={isReady}
      onTogglePlay={() => concertPlayback.toggle()}
      onSeek={seek}
      onSkip={(seconds) => seek(time + seconds)}
      onPrevious={() => concertPlayback.move("previous")}
      onNext={() => concertPlayback.move("next")}
      previousDisabled={!hasPrevious}
      nextDisabled={!hasNext}
      previousLabel={`Previous ${unit}`}
      nextLabel={`Next ${unit}`}
      volume={volume}
      onVolumeChange={(next) => concertPlayback.setVolume(next)}
      modeControl={
        <>
          <button type="button" aria-pressed={autoplay} onClick={() => concertPlayback.setPreferences({ autoplay: !autoplay })} className={`${buttonClass} ${autoplay ? "bg-primary text-primary-foreground" : quietClass}`}>
            <Play aria-hidden size={17} className="fill-current" />Autoplay
          </button>
          {!song && (
            <button type="button" aria-pressed={onlySongs} onClick={() => concertPlayback.setPreferences({ onlySongs: !onlySongs })} title="Skip applause and talk between songs" className={`${buttonClass} ${onlySongs ? "bg-primary text-primary-foreground" : quietClass}`}>
              <Music2 aria-hidden size={18} />Only songs
            </button>
          )}
          {(song || onlySongs) && (
            <PlaybackCustomizer settings={settings} onSettingsChange={(next) => concertPlayback.setPreferences({ settings: next })} isSignedIn={isSignedIn} hasSummary={false} />
          )}
        </>
      }
    />
  );
}

/** What just happened or is about to, when it needs saying. */
function Notice() {
  const problem = useConcertPlayback((state) => state.problem);
  const countdown = useConcertPlayback((state) => state.countdown);
  return (
    <p role="status" className="mt-3 text-[16px] text-muted-foreground empty:hidden">
      {countdown !== null ? (
        <>
          Next concert in {countdown}s.{" "}
          <button type="button" onClick={() => concertPlayback.cancelCountdown()} className="min-h-8 font-bold text-primary underline underline-offset-4">Cancel</button>
        </>
      ) : problem === "skipped" ? "Skipped a video that YouTube cannot play here."
        : problem === "unplayable" ? "YouTube cannot play this video here." : null}
    </p>
  );
}

function NowPlaying({ queue, target, playlists, heartCounts, heartedSongKeys, isSignedIn, shouldFocus, children }: Pick<Props, "playlists" | "heartCounts" | "heartedSongKeys" | "isSignedIn"> & {
  queue: PlaybackQueue;
  target: QueueTarget;
  shouldFocus: boolean;
  children: React.ReactNode;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const autoplay = useConcertPlayback((state) => state.autoplay);
  const isBetweenSongs = useConcertPlayback((state) => state.isBetweenSongs);
  const { item, concert } = target;
  const songKey = `${item.videoId}:${item.song}`;
  const upNext = queue.items.slice(queue.position + 1, queue.position + 1 + UP_NEXT_COUNT)
    .flatMap((_, offset) => {
      const position = queue.position + 1 + offset;
      const next = queueTarget(queue, position);
      return next ? [{ position, next }] : [];
    });

  useLayoutEffect(() => slotRef.current ? concertPlayback.setSlot(slotRef.current) : undefined, []);
  usePlaybackKeys();
  useEffect(() => {
    // The button that was pressed is gone, so the keyboard continues from here.
    if (shouldFocus) titleRef.current?.focus({ preventScroll: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arriving
  }, []);

  return (
    <div className="mt-4 grid min-w-0 items-start gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] short:min-[700px]:grid-cols-[minmax(356px,1.1fr)_minmax(0,1fr)] short:gap-x-6 short:min-[700px]:in-data-[bar=video]:grid-cols-[minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="relative aspect-video min-h-[200px] overflow-hidden rounded-[10px] bg-black max-sm:-mx-4 max-sm:max-w-[100vw] max-sm:rounded-none max-[699px]:short:mx-0 max-[699px]:short:max-w-[356px] max-[699px]:short:rounded-[10px]">
          {/* Under the video, so there is a picture while YouTube loads. */}
          <RecordPicture videoId={concert.videoId} />
          <div ref={slotRef} className="absolute inset-0 h-full w-full" />
        </div>
        <Transport target={target} isSignedIn={isSignedIn} />
        <Notice />
      </div>

      <div className="min-w-0">
        <h2 ref={titleRef} tabIndex={-1} className="text-[32px] leading-none font-extrabold tracking-[-0.045em] [overflow-wrap:anywhere] sm:text-[44px]">{isBetweenSongs ? "Between songs" : titleOf(target)}</h2>
        <p className="mt-2 text-[20px] font-semibold text-muted-foreground">{detailOf(target)}</p>
        {/* Each pick has its own heart and menu: what was added or opened for one says nothing about the next. */}
        <div key={songKey} className="mt-4 flex flex-wrap items-center gap-2">
          {item.song !== null && !isBetweenSongs && (
            <SongHeartButton
              performanceVideoId={item.videoId}
              songIndex={item.song}
              initialHearted={heartedSongKeys.includes(songKey)}
              initialHeartCount={heartCounts[songKey] ?? 0}
              isSignedIn={isSignedIn}
              returnPath={RETURN_PATH}
            />
          )}
          {!isBetweenSongs && <AddToPlaylistButton
            item={item.song === null ? { kind: "video", performanceVideoId: item.videoId } : { kind: "song", performanceVideoId: item.videoId, songIndex: item.song }}
            playlists={playlists.filter(({ type }) => type === (item.song === null ? "videos" : "songs"))}
            isSignedIn={isSignedIn}
            returnPath={RETURN_PATH}
          />}
          <Link href={`/video/${item.videoId}`} className={`${buttonClass} ${quietClass}`}>
            Concert page <ArrowRight aria-hidden size={18} />
          </Link>
        </div>

        <section className="mt-8" aria-labelledby="up-next">
          <h2 id="up-next" className={headingClass}>Up next</h2>
          {!autoplay && upNext.length > 0 && <p className="mt-1 text-[16px] text-muted-foreground">Autoplay is off, so this waits until you press next.</p>}
          {upNext.length === 0 && <p className="mt-1 text-[16px] text-muted-foreground">This is the last one. Shuffle again for more.</p>}
          <ul className="-mx-2 mt-1">
            {upNext.map(({ position, next }) => <PickRow key={position} target={next} onPlay={() => concertPlayback.goTo(position)} />)}
          </ul>
        </section>
        {children}
      </div>
    </div>
  );
}

export function RandomPick({ concerts, firstSong, firstConcert, playlists, heartCounts, heartedSongKeys, isSignedIn, defaultSettings }: Props) {
  const isHydrated = useConcertPlayback((state) => state.isHydrated);
  const queue = useConcertPlayback((state) => state.isQueuePlaying ? state.queue : null);
  const target = queue && queueTarget(queue);
  const waitingItem = useConcertPlayback((state) => state.queue?.items[state.queue.position]);
  const [hasStarted, setHasStarted] = useState(false);
  const concertsById = useMemo(() => Object.fromEntries(concerts.map((concert) => [concert.videoId, concert])), [concerts]);
  useDefaultSettings(defaultSettings);

  useEffect(() => {
    window.addEventListener("pointerdown", warmUpPlayer, { once: true, passive: true });
    window.addEventListener("keydown", warmUpPlayer, { once: true });
    return () => {
      window.removeEventListener("pointerdown", warmUpPlayer);
      window.removeEventListener("keydown", warmUpPlayer);
    };
  }, []);

  function start(kind: PlaybackQueue["kind"], first: QueueItem | null) {
    const next = shuffledQueue(concerts, kind, first ?? undefined);
    if (!next) return;
    setHasStarted(true);
    concertPlayback.startQueue(next);
    trackEvent({ eventName: "adventure_started", source: kind === "songs" ? "songs" : "videos" });
    window.scrollTo(0, 0);
  }

  function playAgain(item: QueueItem) {
    if (concertPlayback.getState().queue) {
      setHasStarted(true);
      concertPlayback.playInQueue(item);
      window.scrollTo(0, 0);
    } else {
      start(item.song === null ? "concerts" : "songs", item);
    }
  }

  return (
    <main className={`px-4 pt-3 pb-16 md:px-6 xl:px-10 ${isHydrated ? "" : "random-pick-waiting"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-[36px] leading-none font-extrabold tracking-[-0.045em] sm:text-[48px]">Random pick</h1>
        {target && (
          <div className="flex gap-2">
            <button type="button" onClick={() => start("songs", null)} aria-label="Shuffle songs" className={`${buttonClass} ${quietClass}`}><Shuffle aria-hidden size={18} />Songs</button>
            <button type="button" onClick={() => start("concerts", null)} aria-label="Shuffle whole concerts" className={`${buttonClass} ${quietClass}`}><Shuffle aria-hidden size={18} />Whole concerts</button>
          </div>
        )}
      </div>

      {queue && target ? (
        <NowPlaying queue={queue} target={target} playlists={playlists} heartCounts={heartCounts} heartedSongKeys={heartedSongKeys} isSignedIn={isSignedIn} shouldFocus={hasStarted}>
          <RecentlyPlayed concerts={concertsById} hidden={target.item} onPlay={playAgain} />
        </NowPlaying>
      ) : (
        <>
          <StartScreen concerts={concerts} firstSong={firstSong} firstConcert={firstConcert} onStart={start} />
          <div className="max-w-[1000px]"><RecentlyPlayed concerts={concertsById} hidden={waitingItem} onPlay={playAgain} /></div>
        </>
      )}
    </main>
  );
}
