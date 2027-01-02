"use client";

import { useLayoutEffect, useRef } from "react";
import { Music2, Play } from "lucide-react";
import { PlayerControls } from "@/components/player-controls";
import { PlaybackCustomizer } from "@/components/playback-customizer";
import { usePlayer } from "@/components/player-context";
import { playingTarget } from "@/lib/concert-playback";
import { RecordPicture } from "@/components/record-picture";
import { standRecord } from "@/lib/record-flight";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";

const switchClass = "inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-[17px] font-semibold transition-[background-color,transform] duration-150 active:scale-[0.97]";
const switchOnClass = "bg-primary text-primary-foreground";
const switchOffClass = "bg-foreground/10 hover:bg-foreground/20";

/**
 * The concert page's video area and controls. The video itself belongs to the
 * site player, which outlives this page; here it only gets a place to sit.
 */
export function VideoEmbed({ hasFavourites }: {
  /** Autoplay picks from this listener's most-played concerts. */
  hasFavourites: boolean;
}) {
  const { concert, isCurrent, isOpen, startTime, preferences, setPreferences, seek, togglePlay, isSignedIn } = usePlayer();
  const { onlySongs: onlySongMode, autoplay: autoplayEnabled, settings } = preferences;
  const slotRef = useRef<HTMLDivElement>(null);
  const currentTime = useConcertPlayback((state) => isCurrent ? state.time : startTime);
  const isPlaying = useConcertPlayback((state) => isCurrent && state.isPlaying);
  const isReady = useConcertPlayback((state) => isCurrent ? state.isReady : isOpen);
  const volume = useConcertPlayback((state) => state.volume);
  const countdown = useConcertPlayback((state) => isCurrent ? state.countdown : null);
  const queued = useConcertPlayback((state) => isCurrent ? playingTarget(state)?.item ?? null : null);
  const hasFailed = useConcertPlayback((state) => isCurrent && state.problem === "unplayable");
  const safeDuration = Math.max(0, concert.duration);

  // The record's picture lands here, coming from the crate, and leaves from here.
  useLayoutEffect(() => {
    if (slotRef.current) return standRecord(concert.videoId, slotRef.current);
  }, [concert.videoId]);

  useLayoutEffect(() => {
    if (isCurrent && slotRef.current) return concertPlayback.setSlot(slotRef.current);
  }, [isCurrent]);

  return (
    <div>
      <div className="relative aspect-video min-h-[200px] overflow-hidden rounded-[10px] bg-black max-sm:-mx-4 max-sm:max-w-[100vw] max-sm:rounded-none">
        {/* Under the video, so there is a picture while YouTube loads. */}
        {!(isOpen && !isCurrent) && <RecordPicture videoId={concert.videoId} />}
        <div ref={slotRef} className="absolute inset-0 h-full w-full" />
        {isOpen && !isCurrent && (
          <button type="button" onClick={togglePlay} aria-label={`Play ${concert.artist}`} className="group absolute inset-0 h-full w-full">
            <RecordPicture videoId={concert.videoId} />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-18 items-center justify-center rounded-full bg-cream text-ink shadow-[0_6px_24px_#0009] transition-transform group-hover:scale-105 group-active:scale-95">
                <Play aria-hidden size={30} className="ml-1 fill-current" />
              </span>
            </span>
          </button>
        )}
      </div>

      <PlayerControls
        currentTime={currentTime}
        rangeStart={0}
        rangeEnd={safeDuration}
        isPlaying={isPlaying}
        isReady={isReady}
        onTogglePlay={togglePlay}
        onSeek={seek}
        onSkip={(seconds) => seek(currentTime + seconds)}
        volume={volume}
        onVolumeChange={(nextVolume) => concertPlayback.setVolume(nextVolume)}
        modeControl={
          <>
            <button
              type="button"
              aria-pressed={onlySongMode}
              onClick={() => setPreferences({ onlySongs: !onlySongMode })}
              data-feature-hint="only-song-mode"
              className={`${switchClass} ${onlySongMode ? switchOnClass : switchOffClass}`}
              title="Skip applause and talk between songs"
            >
              <Music2 aria-hidden size={18} />
              Only songs
            </button>
            <button
              type="button"
              aria-pressed={autoplayEnabled}
              onClick={() => setPreferences({ autoplay: !autoplayEnabled })}
              className={`${switchClass} ${autoplayEnabled ? switchOnClass : switchOffClass}`}
              title={autoplayEnabled ? "Turn off autoplay" : "Turn on autoplay"}
            >
              <Play aria-hidden size={17} className="fill-current" />
              Autoplay
            </button>
          </>
        }
      />

      <p className="mt-3 text-[16px] leading-relaxed text-muted-foreground" role="status" aria-live="polite">
        {countdown !== null ? (
          <>
            Next concert starts in {countdown}s.{" "}
            <button type="button" onClick={() => concertPlayback.cancelCountdown()} className="font-bold text-primary underline underline-offset-4">
              Cancel
            </button>
          </>
        ) : hasFailed
          ? "YouTube cannot play this video here."
          : autoplayEnabled && queued
          ? `Random pick goes on after this ${queued.song === null ? "concert" : "song"}.`
          : queued && queued.song !== null
          ? "Playback stops when this song ends."
          : autoplayEnabled
          ? `When this concert ends, ${isSignedIn && hasFavourites ? "one of your most-played concerts" : "another concert"} starts${onlySongMode ? " in Only songs mode" : ""}.`
          : "Playback stops when this concert ends."}
      </p>

      {onlySongMode && (
        <PlaybackCustomizer
          settings={settings}
          onSettingsChange={(next) => setPreferences({ settings: next })}
          isSignedIn={isSignedIn}
        />
      )}
    </div>
  );
}
