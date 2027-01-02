"use client";

import { useLayoutEffect, useRef } from "react";
import { Music2, Play } from "lucide-react";
import { PlayerControls } from "@/components/player-controls";
import { PlaybackCustomizer } from "@/components/playback-customizer";
import { usePlayer } from "@/components/player-context";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";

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
  const safeDuration = Math.max(0, concert.duration);

  useLayoutEffect(() => {
    if (isCurrent && slotRef.current) return concertPlayback.setSlot(slotRef.current);
  }, [isCurrent]);

  return (
    <div className="mb-4 md:max-w-[680px]">
      <div className="relative aspect-video rounded-[10px] overflow-hidden border border-border bg-black">
        <div ref={slotRef} className="absolute inset-0 h-full w-full" />
        {isOpen && !isCurrent && (
          <button type="button" onClick={togglePlay} aria-label={`Play ${concert.artist}`} className="group absolute inset-0 h-full w-full">
            <YouTubeThumbnail videoId={concert.videoId} alt="" className="h-full w-full" sizes="(max-width: 768px) 100vw, 680px" />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-105">
                <Play aria-hidden size={26} className="ml-1 fill-current" />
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
        compact
        modeControl={
          <>
            <button
              type="button"
              aria-pressed={autoplayEnabled}
              onClick={() => setPreferences({ autoplay: !autoplayEnabled })}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                autoplayEnabled
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-input text-muted-foreground hover:border-primary/50 hover:text-foreground"
              }`}
              title={autoplayEnabled ? "Turn off autoplay after this concert" : "Turn on autoplay after this concert"}
            >
              <Play aria-hidden size={13} className="fill-current" />
              <span className="hidden sm:inline">Autoplay</span>
            </button>
            <button
              type="button"
              aria-pressed={onlySongMode}
              onClick={() => setPreferences({ onlySongs: !onlySongMode })}
              data-feature-hint="only-song-mode"
              className={`group relative inline-flex shrink-0 items-center gap-1.5 overflow-hidden rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-all ${
                onlySongMode
                  ? "border-primary/60 bg-primary/15 text-primary shadow-[0_0_18px_oklch(0.68_0.17_25_/_0.25)]"
                  : "border-primary/30 bg-[linear-gradient(120deg,oklch(0.68_0.17_25_/_0.12),transparent)] text-foreground hover:-translate-y-px hover:border-primary/60 hover:shadow-[0_0_16px_oklch(0.68_0.17_25_/_0.18)]"
              }`}
              title="Skip applause and talk between mapped songs"
            >
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 -translate-x-full skew-x-[-20deg] bg-primary/25 transition-transform duration-500 group-hover:translate-x-[430%]" />
              <Music2 aria-hidden size={13} className="relative" />
              <span className="relative sm:hidden">Songs</span>
              <span className="relative hidden sm:inline">Only songs</span>
            </button>
          </>
        }
      />

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground" role="status" aria-live="polite">
        {countdown !== null ? (
          <>
            Next concert starts in {countdown}s.{" "}
            <button type="button" onClick={() => concertPlayback.cancelCountdown()} className="font-semibold text-primary underline-offset-2 hover:underline">
              Cancel
            </button>
          </>
        ) : autoplayEnabled
          ? `Autoplay is on: when this concert ends, ${isSignedIn && hasFavourites ? "one of your most-played Tiny Desk concerts" : "a different Tiny Desk concert"} will start${onlySongMode ? " in Only songs mode" : ""}.`
          : "Autoplay is off: playback will stop when this concert ends."}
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
