/**
 * Lays a concert out along the player bar: one section per song, with the
 * talking between songs as thin gaps. Sections follow song length, but a very
 * short song still gets enough room to hit, so positions are converted to
 * times section by section rather than with one scale for the whole bar.
 */
export type TimelineClip = { clipStart: number; clipEnd: number };

export type TimelineSection = {
  kind: "song" | "talk";
  /** Position in the songs array, or null for talking and for concerts without a song map. */
  song: number | null;
  start: number;
  end: number;
  /** Pixels from the left edge of the bar. */
  left: number;
  width: number;
};

const MIN_SONG_WIDTH = 24;
const MIN_TALK_WIDTH = 4;
/** Shorter gaps are boundary rounding, not talking. */
const MIN_TALK_SECONDS = 1;

function splitConcert(songs: readonly TimelineClip[], duration: number) {
  const clips = songs
    .map((clip, song) => ({ song, start: Math.max(0, clip.clipStart), end: Math.min(duration, clip.clipEnd) }))
    .filter((clip) => clip.end > clip.start)
    .sort((a, b) => a.start - b.start);
  if (clips.length === 0) return duration > 0 ? [{ kind: "song" as const, song: null, start: 0, end: duration }] : [];

  const sections: Omit<TimelineSection, "left" | "width">[] = [];
  let cursor = 0;
  clips.forEach((clip, index) => {
    // Overlapping songs: the next one wins from where it starts.
    const end = Math.min(clip.end, clips[index + 1]?.start ?? clip.end);
    if (end <= clip.start) return;
    if (clip.start - cursor >= MIN_TALK_SECONDS) sections.push({ kind: "talk", song: null, start: cursor, end: clip.start });
    else if (sections.length > 0) sections[sections.length - 1].end = clip.start;
    sections.push({ kind: "song", song: clip.song, start: clip.start, end });
    cursor = end;
  });
  if (duration - cursor >= MIN_TALK_SECONDS) sections.push({ kind: "talk", song: null, start: cursor, end: duration });
  return sections;
}

export function buildTimeline(songs: readonly TimelineClip[], duration: number, width: number): TimelineSection[] {
  const sections = splitConcert(songs, duration);
  if (sections.length === 0 || width <= 0) return [];

  const minimums: number[] = sections.map((section) => section.kind === "song" ? MIN_SONG_WIDTH : MIN_TALK_WIDTH);
  const wanted = minimums.reduce((total, minimum) => total + minimum, 0);
  if (wanted > width) minimums.forEach((minimum, index) => { minimums[index] = minimum * width / wanted; });

  // Sections too short for their minimum get exactly that; the rest share what is left by length.
  const isFixed = sections.map(() => false);
  let scale = 0;
  for (let changed = true; changed;) {
    const fixedWidth = minimums.reduce((total, minimum, index) => total + (isFixed[index] ? minimum : 0), 0);
    const seconds = sections.reduce((total, section, index) => total + (isFixed[index] ? 0 : section.end - section.start), 0);
    scale = seconds > 0 ? (width - fixedWidth) / seconds : 0;
    changed = false;
    sections.forEach((section, index) => {
      if (isFixed[index] || (section.end - section.start) * scale >= minimums[index]) return;
      isFixed[index] = true;
      changed = true;
    });
  }

  let left = 0;
  return sections.map((section, index) => {
    const sectionWidth = isFixed[index] ? minimums[index] : (section.end - section.start) * scale;
    const placed = { ...section, left, width: sectionWidth };
    left += sectionWidth;
    return placed;
  });
}

export function sectionAtPosition(timeline: readonly TimelineSection[], x: number): TimelineSection | null {
  return timeline.find((section) => x < section.left + section.width) ?? timeline.at(-1) ?? null;
}

export function sectionAtTime(timeline: readonly TimelineSection[], time: number): TimelineSection | null {
  return timeline.find((section) => time >= section.start && time < section.end) ?? null;
}

/** The time under a position, kept inside the given section. */
export function timeAtPosition(section: TimelineSection, x: number): number {
  const progress = section.width > 0 ? Math.min(1, Math.max(0, (x - section.left) / section.width)) : 0;
  // Stop just short of the end, which already belongs to the next section.
  return Math.min(section.start + progress * (section.end - section.start), Math.max(section.start, section.end - 0.25));
}

export type TimelinePress = { section: TimelineSection; time: number };

/**
 * What pressing the bar does: another song starts from its beginning, while the
 * song that is playing (and any talking) moves to the exact point pressed.
 */
export function resolveTimelinePress(
  timeline: readonly TimelineSection[],
  x: number,
  currentTime: number,
  onlySongs = false,
): TimelinePress | null {
  let section = sectionAtPosition(timeline, x);
  // Only songs mode skips talking, so a press there means the song that follows it.
  if (section?.kind === "talk" && onlySongs) {
    const from = section.start;
    section = timeline.find((candidate) => candidate.kind === "song" && candidate.start >= from) ?? null;
  }
  if (!section) return null;
  const isOtherSong = section.kind === "song" && section !== sectionAtTime(timeline, currentTime);
  return { section, time: isOtherSong ? section.start : timeAtPosition(section, x) };
}
