"use client";

import { useRef, useState } from "react";
import { Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { formatTime } from "@/lib/format";
import { VolumeMeter } from "@/components/volume-meter";

type PlayerControlsProps = {
  currentTime: number;
  rangeStart: number;
  rangeEnd: number;
  isPlaying: boolean;
  isReady: boolean;
  onTogglePlay: () => void;
  onSeek: (seconds: number, allowSeekAhead: boolean) => void;
  onSkip: (seconds: number) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  previousLabel?: string;
  nextLabel?: string;
  onPreviousSong?: () => void;
  onNextSong?: () => void;
  previousSongDisabled?: boolean;
  nextSongDisabled?: boolean;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  isShuffling?: boolean;
  onToggleShuffle?: () => void;
  isLooping?: boolean;
  onToggleLoop?: () => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  volume: number;
  onVolumeChange: (volume: number) => void;
  playButtonHintTarget?: string;
  modeControl?: React.ReactNode;
};

const roundButtonClass = "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-default disabled:opacity-40";
const textButtonClass = "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-foreground/10 px-3 text-[16px] font-semibold transition-colors hover:bg-foreground/20 disabled:cursor-default disabled:opacity-40";

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function PlayerControls({
  currentTime,
  rangeStart,
  rangeEnd,
  isPlaying,
  isReady,
  onTogglePlay,
  onSeek,
  onSkip,
  onPrevious,
  onNext,
  previousLabel = "Previous song",
  nextLabel = "Next song",
  onPreviousSong,
  onNextSong,
  previousSongDisabled = false,
  nextSongDisabled = false,
  previousDisabled = false,
  nextDisabled = false,
  isShuffling = false,
  onToggleShuffle,
  isLooping = false,
  onToggleLoop,
  onScrubStart,
  onScrubEnd,
  volume,
  onVolumeChange,
  playButtonHintTarget,
  modeControl,
}: PlayerControlsProps) {
  const duration = Math.max(0, rangeEnd - rangeStart);
  const sliderMax = Math.max(0.1, duration);
  const currentRelativeTime = clamp(currentTime - rangeStart, 0, duration);
  const [draftValue, setDraftValue] = useState<number | null>(null);
  const [showMore, setShowMore] = useState(false);
  const draftValueRef = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
  const displayedValue = draftValue ?? currentRelativeTime;
  const canInteract = isReady && duration > 0;

  function beginScrub(event?: React.PointerEvent<HTMLInputElement>) {
    if (!canInteract) return;
    if (event) event.currentTarget.setPointerCapture(event.pointerId);
    draftValueRef.current = currentRelativeTime;
    setDraftValue(currentRelativeTime);
    if (!scrubbingRef.current) {
      scrubbingRef.current = true;
      onScrubStart?.();
    }
  }

  function changeScrub(value: string) {
    const nextValue = clamp(Number(value), 0, duration);
    if (!Number.isFinite(nextValue)) return;
    if (!scrubbingRef.current) beginScrub();
    draftValueRef.current = nextValue;
    setDraftValue(nextValue);
    onSeek(rangeStart + nextValue, false);
  }

  function commitScrub() {
    const nextValue = draftValueRef.current;
    if (nextValue !== null) onSeek(rangeStart + nextValue, true);
    draftValueRef.current = null;
    setDraftValue(null);
    if (scrubbingRef.current) {
      scrubbingRef.current = false;
      onScrubEnd?.();
    }
  }

  const playButton = (
    <button
      type="button"
      onClick={onTogglePlay}
      disabled={!isReady}
      data-feature-hint={playButtonHintTarget}
      className="flex size-13 shrink-0 items-center justify-center rounded-full bg-cream text-ink transition-transform duration-150 hover:scale-105 active:scale-95 disabled:cursor-wait disabled:opacity-60"
      aria-label={isPlaying ? "Pause" : "Play"}
    >
      {isPlaying ? <Pause aria-hidden size={24} className="fill-current" /> : <Play aria-hidden size={24} className="ml-0.5 fill-current" />}
    </button>
  );
  const seekBar = (
    <>
      <label className="block">
        <span className="sr-only">Seek video</span>
        <input
          type="range"
          min={0}
          max={sliderMax}
          step={0.1}
          value={Math.min(displayedValue, sliderMax)}
          onPointerDown={beginScrub}
          onPointerUp={commitScrub}
          onPointerCancel={commitScrub}
          onLostPointerCapture={commitScrub}
          onKeyUp={commitScrub}
          onBlur={commitScrub}
          onChange={(event) => changeScrub(event.target.value)}
          disabled={!canInteract}
          className="h-6 w-full accent-primary disabled:opacity-50"
          aria-label="Seek video"
          aria-valuetext={`${formatTime(displayedValue)} of ${formatTime(duration)}`}
        />
      </label>
      <div className="flex justify-between font-mono text-[15px] text-muted-foreground">
        <span>{formatTime(displayedValue)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </>
  );
  const loopButton = onToggleLoop && (
    <button
      type="button"
      onClick={onToggleLoop}
      disabled={!isReady}
      aria-pressed={isLooping}
      aria-label={isLooping ? "Turn off loop" : "Loop current song"}
      className={`${roundButtonClass} ${isLooping ? "bg-primary text-primary-foreground" : "hover:bg-foreground/10"}`}
    >
      <Repeat2 size={20} aria-hidden />
    </button>
  );
  const shuffleButton = onToggleShuffle && (
    <button
      type="button"
      onClick={onToggleShuffle}
      disabled={!isReady}
      aria-pressed={isShuffling}
      aria-label={isShuffling ? "Turn off shuffle" : "Shuffle playlist"}
      className={`${roundButtonClass} ${isShuffling ? "bg-primary text-primary-foreground" : "hover:bg-foreground/10"}`}
    >
      <Shuffle size={19} aria-hidden />
    </button>
  );
  const skipButtons = (
    <>
      <button type="button" onClick={() => onSkip(-10)} disabled={!isReady} className={textButtonClass} aria-label="Skip back 10 seconds">−10s</button>
      <button type="button" onClick={() => onSkip(30)} disabled={!isReady} className={textButtonClass} aria-label="Skip ahead 30 seconds">+30s</button>
    </>
  );
  const previousButton = onPrevious && (
    <button type="button" onClick={onPrevious} disabled={!isReady || previousDisabled} className={`${roundButtonClass} hover:bg-foreground/10`} aria-label={previousLabel} title={previousLabel}>
      <SkipBack size={20} className="fill-current" aria-hidden />
    </button>
  );
  const nextButton = onNext && (
    <button type="button" onClick={onNext} disabled={!isReady || nextDisabled} className={`${roundButtonClass} hover:bg-foreground/10`} aria-label={nextLabel} title={nextLabel}>
      <SkipForward size={20} className="fill-current" aria-hidden />
    </button>
  );

  return (
    <section className="mt-3" aria-label="Playback controls">
      {seekBar}
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="max-w-36">
          <VolumeMeter value={volume} onChange={onVolumeChange} disabled={!isReady} compact />
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          {previousButton}
          {playButton}
          {nextButton}
        </div>
        <div className="flex items-center justify-end gap-1">
          {loopButton}
          <button type="button" onClick={() => setShowMore((open) => !open)} className={textButtonClass} aria-expanded={showMore}>More</button>
        </div>
      </div>

      {showMore && (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {shuffleButton}
          {skipButtons}
        </div>
      )}

      {(onPreviousSong || onNextSong) && (
        <div className="mt-3 flex items-center justify-center gap-2">
          {onPreviousSong && (
            <button type="button" onClick={onPreviousSong} disabled={!isReady || previousSongDisabled} className={textButtonClass} title="Previous song in this video">
              <SkipBack size={16} className="fill-current" aria-hidden />
              Previous song
            </button>
          )}
          {onNextSong && (
            <button type="button" onClick={onNextSong} disabled={!isReady || nextSongDisabled} className={textButtonClass} title="Next song in this video">
              Next song
              <SkipForward size={16} className="fill-current" aria-hidden />
            </button>
          )}
        </div>
      )}

      {modeControl && <div className="mt-3 flex flex-wrap items-center gap-2">{modeControl}</div>}
    </section>
  );
}
