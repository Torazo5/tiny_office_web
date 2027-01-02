import type { PlayableSong } from "@/lib/concert-playback";

/**
 * The record crate: every concert in one line, grouped by genre, with a divider
 * card in front of each group. Positions in that line are called "index".
 */
export const GENRES = [
  "R&B and soul",
  "Hip-hop",
  "Pop",
  "Latin",
  "Indie and rock",
  "Folk and country",
  "Jazz, classical and stage",
  "Reggae and Afrobeats",
  // Concerts that data/genres.json does not know yet, so ones added since it was last edited.
  "New arrivals",
] as const;

export const NEW_ARRIVALS = GENRES.length - 1;

export type CrateRecord = {
  videoId: string;
  artist: string;
  /** Position in GENRES. */
  genre: number;
  /** Where the faces are in the picture, 0 (left) to 100 (right). */
  focus: number;
  duration: number;
  rating: number | null;
  ratingCount: number;
  songs: PlayableSong[];
};

export type CrateItem = { kind: "divider"; genre: number } | { kind: "record"; record: CrateRecord };
export type CrateSection = { genre: number; /** Index of the divider card. */ start: number; count: number };

/** A few concerts have no song list yet. */
export function songCount({ songs }: CrateRecord) {
  return songs.length === 0 ? "Whole concert" : `${songs.length} ${songs.length === 1 ? "song" : "songs"}`;
}

type SongRow = [index: number, title: string, start: number, end: number, overlap?: 0 | 1, fadeStart?: number | null, fadeEnd?: number | null];
/** Compact form for the network: names of fields would double the size. */
export type CrateRow = [videoId: string, artist: string, genre: number, focus: number, duration: number, rating: number | null, ratingCount: number, songs: SongRow[]];

export function packRecord(record: CrateRecord): CrateRow {
  return [
    record.videoId, record.artist, record.genre, record.focus, record.duration,
    record.rating === null ? null : Math.round(record.rating * 10) / 10, record.ratingCount,
    record.songs.map((song): SongRow => song.overlapDetected || song.fadeOutStart != null || song.fadeOutEnd != null
      ? [song.index, song.title, song.clipStart, song.clipEnd, song.overlapDetected ? 1 : 0, song.fadeOutStart ?? null, song.fadeOutEnd ?? null]
      : [song.index, song.title, song.clipStart, song.clipEnd]),
  ];
}

export function unpackRecord([videoId, artist, genre, focus, duration, rating, ratingCount, songs]: CrateRow): CrateRecord {
  return {
    videoId, artist, genre, focus, duration, rating, ratingCount,
    songs: songs.map(([index, title, clipStart, clipEnd, overlap = 0, fadeOutStart = null, fadeOutEnd = null]) => ({
      index, title, clipStart, clipEnd, overlapDetected: overlap === 1, fadeOutStart, fadeOutEnd,
    })),
  };
}

/**
 * All of the crate, or only the part around the front record. The page is
 * served with a part, and the rest arrives right after.
 */
export class Crate {
  readonly sections: readonly CrateSection[];
  readonly length: number;
  readonly isComplete: boolean;
  private readonly records: ReadonlyMap<number, CrateRecord>;
  private readonly indexes: ReadonlyMap<string, number>;

  constructor(sections: readonly CrateSection[], records: ReadonlyMap<number, CrateRecord>) {
    this.sections = sections;
    this.records = records;
    this.length = sections.reduce((total, section) => total + section.count + 1, 0);
    this.isComplete = records.size === this.length - sections.length;
    this.indexes = new Map([...records].map(([index, record]) => [record.videoId, index]));
  }

  /** Records keep the order they come in within their genre. */
  static from(records: readonly CrateRecord[]) {
    const groups = GENRES.map((_, genre) => records.filter((record) => record.genre === genre));
    const sections: CrateSection[] = [];
    const placed = new Map<number, CrateRecord>();
    let index = 0;
    groups.forEach((group, genre) => {
      if (group.length === 0) return;
      sections.push({ genre, start: index, count: group.length });
      index += 1;
      for (const record of group) placed.set(index++, record);
    });
    return new Crate(sections, placed);
  }

  sectionAt(index: number): CrateSection | undefined {
    return this.sections.findLast((section) => section.start <= index);
  }

  isDivider(index: number) {
    return this.sections.some((section) => section.start === index);
  }

  /** Undefined outside the crate, and for records that have not arrived yet. */
  itemAt(index: number): CrateItem | undefined {
    const record = this.records.get(index);
    if (record) return { kind: "record", record };
    const section = this.sections.find((candidate) => candidate.start === index);
    return section && { kind: "divider", genre: section.genre };
  }

  recordAt(index: number) {
    return this.records.get(index);
  }

  indexOf(videoId: string) {
    return this.indexes.get(videoId) ?? -1;
  }

  /** The nearest record: a divider never stays in front. */
  settle(index: number, direction = 1) {
    const inside = Math.min(this.length - 1, Math.max(0, index));
    if (!this.isDivider(inside)) return inside;
    return direction < 0 && inside > 0 ? inside - 1 : inside + 1;
  }

  /** What the server sends with the page. */
  slice(from: number, to: number): CrateSlice {
    const rows: [number, CrateRow][] = [];
    for (let index = Math.max(0, from); index <= Math.min(this.length - 1, to); index += 1) {
      const record = this.records.get(index);
      if (record) rows.push([index, packRecord(record)]);
    }
    return { sections: this.sections.map(({ genre, start, count }) => [genre, start, count]), rows };
  }

  static fromSlice({ sections, rows }: CrateSlice) {
    return new Crate(
      sections.map(([genre, start, count]) => ({ genre, start, count })),
      new Map(rows.map(([index, row]) => [index, unpackRecord(row)])),
    );
  }
}

export type CrateSlice = { sections: [genre: number, start: number, count: number][]; rows: [index: number, row: CrateRow][] };

/** Sleeve paper, with the ink that reads on it. */
const SLEEVES = [
  ["#1f7a78", "#fff"], ["#f3dfb4", "#1d110a"], ["#c8402b", "#fff"], ["#e6a52d", "#1d110a"], ["#2b4a86", "#fff"],
  ["#f08a5d", "#1d110a"], ["#3f7046", "#fff"], ["#f2b8b5", "#1d110a"], ["#7e2440", "#fff"], ["#86b9c4", "#1d110a"],
] as const;

/** Steps through the colors so that neighbors always differ. */
export function sleeveAt(index: number) {
  const [paper, ink] = SLEEVES[(((index * 3) % SLEEVES.length) + SLEEVES.length) % SLEEVES.length];
  return { paper, ink };
}

/** Session cookie, so the server can draw the crate where the visitor left it. */
export const CRATE_PLACE_COOKIE = "tiny-office-crate";
export type CratePlace = { videoId: string; isSpread: boolean };

export function formatCratePlace({ videoId, isSpread }: CratePlace) {
  return `${videoId}.${isSpread ? "spread" : "crate"}`;
}

export function parseCratePlace(value: string | undefined): CratePlace | null {
  const match = /^([\w-]{5,20})\.(spread|crate)$/.exec(value ?? "");
  return match && { videoId: match[1], isSpread: match[2] === "spread" };
}
