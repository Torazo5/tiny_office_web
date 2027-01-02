"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PlayableConcert } from "@/lib/concert-playback";
import { formatTime } from "@/lib/format";
import { concertPlayback, useConcertPlayback } from "@/lib/site-playback";
import {
  buildTimeline,
  resolveTimelinePress,
  sectionAtTime,
  timeAtPosition,
  type TimelinePress,
  type TimelineSection,
} from "@/lib/song-timeline";

const TITLE_MIN_WIDTH = 56;
const NUMBER_MIN_WIDTH = 16;
const SEEK_KEYS: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 };

/**
 * The concert split into its songs. Pressing another song goes to its start;
 * inside the playing song, press or drag to any point. `onPreview` gets a few
 * words about what pressing here would do.
 */
export function PlayerTimeline({ concert, onPreview }: { concert: PlayableConcert; onPreview: (text: string | null) => void }) {
  const time = useConcertPlayback((state) => state.time);
  const trackRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const timeline = useMemo(() => buildTimeline(concert.songs, concert.duration, width), [concert, width]);
  const [preview, setPreview] = useState<TimelinePress | null>(null);
  /** While pressing. `scrubbed` is the playing song when the press began inside it: the drag stays in it. */
  const gestureRef = useRef<{ scrubbed: TimelineSection | null } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [focusedSong, setFocusedSong] = useState<number | null>(null);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(() => setWidth(track.clientWidth));
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const current = sectionAtTime(timeline, time);
  const shownTime = isScrubbing && preview ? preview.time : time;
  const songSections = timeline.filter((section) => section.kind === "song");
  const tabStop = songSections.find((section) => section.song === focusedSong) ?? (current?.kind === "song" ? current : songSections[0]);

  function songOf(section: TimelineSection | null) {
    return section?.song == null ? null : concert.songs[section.song];
  }

  function pressAt(event: React.PointerEvent) {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const scrubbed = gestureRef.current?.scrubbed;
    if (scrubbed) return { section: scrubbed, time: timeAtPosition(scrubbed, x) };
    const state = concertPlayback.getState();
    return resolveTimelinePress(timeline, x, state.time, state.onlySongs);
  }

  function endGesture() {
    gestureRef.current = null;
    setIsScrubbing(false);
    setPreview(null);
  }

  function describe() {
    if (!preview) return null;
    const song = songOf(preview.section);
    if (preview.section.kind === "talk") return `Talking, ${formatTime(preview.time)}`;
    if (!song) return `Go to ${formatTime(preview.time)}`;
    if (preview.section.start === current?.start) return `${song.title}, ${formatTime(preview.time - song.clipStart)}`;
    return `Play ${song.title}`;
  }

  const description = describe();
  useEffect(() => onPreview(description), [description, onPreview]);

  return (
    <div className="min-w-0 self-center [grid-area:timeline] md:mr-4 short:mr-0">
      <div
        ref={trackRef}
        role="group"
        aria-label="Songs in this concert"
        className="relative h-11 cursor-pointer touch-pan-y select-none short:h-10"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const press = pressAt(event);
          if (!press) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const isInCurrent = press.section.kind === "song" && press.section.start === current?.start;
          gestureRef.current = { scrubbed: isInCurrent ? press.section : null };
          setIsScrubbing(isInCurrent);
          setPreview(press);
        }}
        onPointerMove={(event) => setPreview(pressAt(event))}
        onPointerUp={(event) => {
          if (!gestureRef.current) return;
          const press = pressAt(event);
          endGesture();
          if (press) concertPlayback.seek(press.time);
        }}
        onPointerCancel={endGesture}
        onPointerLeave={() => {
          if (!gestureRef.current) setPreview(null);
        }}
      >
        {timeline.map((section) => {
          const box = { left: section.left, width: section.width };
          if (section.kind === "talk") {
            return (
              <div key={section.start} aria-hidden style={box} className="absolute inset-y-0 flex items-center px-px">
                <span className={`w-full border-t-2 border-dotted ${section === current ? "border-primary" : "border-foreground/45"}`} />
              </div>
            );
          }
          const song = songOf(section);
          const isCurrent = section === current;
          const isTargeted = preview?.section.start === section.start;
          const progress = (shownTime - section.start) / (section.end - section.start);
          const name = song ? `${song.title}, ${formatTime(section.end - section.start)}` : concert.artist;
          return (
            <button
              key={section.start}
              type="button"
              data-song={section.song ?? undefined}
              style={box}
              tabIndex={section === tabStop ? 0 : -1}
              aria-label={name}
              aria-current={isCurrent ? "true" : undefined}
              className="absolute inset-y-0 px-px outline-none focus-visible:z-10 focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-foreground"
              onFocus={() => setFocusedSong(section.song)}
              onBlur={() => setFocusedSong(null)}
              onClick={(event) => {
                // Pointer presses are handled by the track; this is the keyboard or a screen reader.
                if (event.detail === 0) concertPlayback.seek(section.start);
              }}
              onKeyDown={(event) => {
                const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
                if (step === undefined) return;
                event.preventDefault();
                const position = Math.min(songSections.length - 1, Math.max(0, songSections.indexOf(section) + step));
                trackRef.current?.querySelectorAll<HTMLButtonElement>("button")[position]?.focus();
              }}
            >
              <span
                className={`relative flex h-full items-center overflow-hidden rounded-[5px] px-1.5 text-left text-[12px] font-semibold transition-colors duration-150 md:px-2 md:text-[14px] short:text-[12px] ${
                  isCurrent
                    ? "bg-[#e6d2b6] text-primary-foreground"
                    : isTargeted
                      ? "bg-foreground/35 text-foreground"
                      : "bg-foreground/17 text-foreground"
                }`}
              >
                {isCurrent && (
                  <span
                    aria-hidden
                    className="absolute inset-0 origin-left bg-primary"
                    style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }}
                  />
                )}
                {section.width >= TITLE_MIN_WIDTH && <span className="relative truncate">{song?.title}</span>}
                {section.width < TITLE_MIN_WIDTH && section.width >= NUMBER_MIN_WIDTH && song && (
                  <span className="relative w-full text-center font-mono text-[12px]">{song.index}</span>
                )}
              </span>
            </button>
          );
        })}

        {current?.kind === "song" && (
          <div
            role="slider"
            tabIndex={0}
            aria-label="Position in this song"
            aria-valuemin={0}
            aria-valuemax={Math.round(current.end - current.start)}
            aria-valuenow={Math.round(time - current.start)}
            aria-valuetext={`${formatTime(time - current.start)} of ${formatTime(current.end - current.start)}`}
            style={{ left: current.left, width: current.width }}
            className="pointer-events-none absolute -inset-y-0.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            onKeyDown={(event) => {
              const step = SEEK_KEYS[event.key];
              const target = event.key === "Home" ? current.start : event.key === "End" ? current.end - 5 : step && time + step;
              if (target === undefined) return;
              event.preventDefault();
              concertPlayback.seek(Math.min(Math.max(current.start, target), Math.max(current.start, current.end - 0.25)));
            }}
          />
        )}
      </div>
    </div>
  );
}
