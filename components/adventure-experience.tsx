"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, History, Shuffle } from "lucide-react";
import { AddToPlaylistButton } from "@/components/add-to-playlist-button";
import { PlaylistPlayer } from "@/components/playlist-player";
import { AdventurePlayFeatureHints, AdventureSetupFeatureHints } from "@/components/feature-hints";
import { RecentlyPlayedPanel, useRecentlyPlayed } from "@/components/recently-played";
import { trackEvent } from "@/components/analytics";
import { filterAdventureSongOptions, isAdventureSongRollable } from "@/lib/adventure";
import { openPagePlace, type PagePlace } from "@/lib/page-memory";
import { playlistTrackKey } from "@/lib/playback-place";
import type { PlaybackSettings } from "@/lib/playback-settings";
import type {
  PlaylistSongOption,
  PlaylistSummary,
  PlaylistTrack,
  PlaylistVideoOption,
} from "@/lib/types";

type AdventureSource = "songs" | "videos";
type AdventureMode = "song-only" | "normal";

type AdventureSession = {
  /** New for every shuffle, so a fresh queue starts at its first track. */
  id: string;
  source: AdventureSource;
  mode: AdventureMode;
  tracks: PlaylistTrack[];
};

function shuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function makeSongTracks(options: PlaylistSongOption[]): PlaylistTrack[] {
  return options
    .filter(isAdventureSongRollable)
    .map((song, index) => ({
      ...song,
      index: index + 1,
      position: index + 1,
      songClips: [],
    }));
}

function makeVideoTracks(options: PlaylistVideoOption[], mode: AdventureMode): PlaylistTrack[] {
  return options
    .filter((video) => video.duration > 0)
    .map((video, index) => {
      const firstPlayableSong = video.songClips.find((clip) => clip.clipEnd > clip.clipStart);
      return {
        ...video,
        index: index + 1,
        position: index + 1,
        songIndex: null,
        clipStart: mode === "song-only" ? firstPlayableSong?.clipStart ?? 0 : 0,
        clipEnd: video.duration,
        songClips: video.songClips,
      };
    });
}

type SavedAdventure = { id: string | null; source: AdventureSource; mode: AdventureMode; queue: string[] | null };

function parseSavedAdventure(value: unknown): SavedAdventure | null {
  if (!value || typeof value !== "object") return null;
  const saved = value as Partial<SavedAdventure>;
  if (saved.source !== "songs" && saved.source !== "videos") return null;
  if (saved.mode !== "song-only" && saved.mode !== "normal") return null;
  const queue = Array.isArray(saved.queue) ? saved.queue.filter((key) => typeof key === "string") : null;
  return { id: typeof saved.id === "string" ? saved.id : null, source: saved.source, mode: saved.mode, queue };
}

function sourceLabel(source: AdventureSource) {
  return source === "songs" ? "Songs" : "Videos";
}

function modeLabel(mode: AdventureMode) {
  return mode === "song-only" ? "Song-only mode" : "Normal mode";
}

function AdventureSetup({
  songOptions,
  videoOptions,
  source,
  mode,
  onSourceChange,
  onModeChange,
  onStart,
  recentlyPlayed,
  onPlayRecentlyPlayed,
  onClearRecentlyPlayed,
}: {
  songOptions: PlaylistSongOption[];
  videoOptions: PlaylistVideoOption[];
  source: AdventureSource;
  mode: AdventureMode;
  onSourceChange: (source: AdventureSource) => void;
  onModeChange: (mode: AdventureMode) => void;
  onStart: () => void;
  recentlyPlayed: PlaylistTrack[];
  onPlayRecentlyPlayed: (track: PlaylistTrack) => void;
  onClearRecentlyPlayed: () => void;
}) {
  const availableCount = source === "songs" ? songOptions.length : videoOptions.length;
  const availableLabel = source === "songs" ? "song clips" : "performances";
  const [showRecentlyPlayed, setShowRecentlyPlayed] = useState(false);

  return (
    <main className="px-4 pt-6 pb-16 md:px-6 xl:px-10">
      <div className="max-w-[1100px]">
        <div className="mb-8 flex flex-col items-start justify-between gap-5 sm:flex-row sm:gap-8">
          <div className="max-w-[650px]">
            <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px] mb-4">Random pick</h1>
            <p className="text-[19px] leading-relaxed text-muted-foreground">
              Let Tiny Office choose what plays next. Set the kind of discovery you want, then press start for a shuffled queue.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRecentlyPlayed((isOpen) => !isOpen)}
            aria-expanded={showRecentlyPlayed}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-[17px] font-semibold transition-colors ${showRecentlyPlayed ? "bg-primary text-primary-foreground" : "bg-foreground/10 hover:bg-foreground/20"}`}
          >
            <History aria-hidden className="size-4" />
            Recently played
            {recentlyPlayed.length > 0 && (
              <span className="font-mono opacity-70">
                {recentlyPlayed.length}
              </span>
            )}
          </button>
        </div>

        {showRecentlyPlayed && (
          <RecentlyPlayedPanel
            tracks={recentlyPlayed}
            onPlay={onPlayRecentlyPlayed}
            onClear={onClearRecentlyPlayed}
            onClose={() => setShowRecentlyPlayed(false)}
          />
        )}

        <div data-feature-hint="adventure-options" className="grid gap-x-10 gap-y-8 rounded-xl lg:grid-cols-2">
          <section>
            <h2 className="text-[25px] leading-tight font-extrabold mb-1">What should we play?</h2>
            <p className="mb-4 text-[16px] text-muted-foreground">Choose individual song clips or full Tiny Desk performances.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ["songs", "Songs", "Jump from song to song."],
                ["videos", "Videos", "Play full performances in a random order."],
              ] as const).map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={source === value}
                  onClick={() => onSourceChange(value)}
                  className={`flex flex-col items-stretch justify-start rounded-xl p-4 text-left transition-[background-color,transform] duration-150 focus-visible:outline-3 active:scale-[0.98] ${
                    source === value ? "bg-primary text-primary-foreground" : "bg-foreground/10 hover:bg-foreground/20"
                  }`}
                >
                  <span className="flex items-center justify-between gap-3 text-[22px] font-extrabold tracking-[-0.03em]">
                    {label}
                    {source === value && <Check aria-hidden size={22} strokeWidth={3} />}
                  </span>
                  <span className="mt-1 block text-[16px] leading-snug opacity-80">{description}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-[25px] leading-tight font-extrabold mb-1">How should it play?</h2>
            <p className="mb-4 text-[16px] text-muted-foreground">
              Song-only mode matters most for videos: it skips the gaps between mapped songs.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ["song-only", "Song only", "Skip non-song gaps and keep the music moving."],
                ["normal", "Normal", "Let each performance play naturally from start to finish."],
              ] as const).map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => onModeChange(value)}
                  className={`flex flex-col items-stretch justify-start rounded-xl p-4 text-left transition-[background-color,transform] duration-150 focus-visible:outline-3 active:scale-[0.98] ${
                    mode === value ? "bg-primary text-primary-foreground" : "bg-foreground/10 hover:bg-foreground/20"
                  }`}
                >
                  <span className="flex items-center justify-between gap-3 text-[22px] font-extrabold tracking-[-0.03em]">
                    {label}
                    {mode === value && <Check aria-hidden size={22} strokeWidth={3} />}
                  </span>
                  <span className="mt-1 block text-[16px] leading-snug opacity-80">{description}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-9 flex flex-col items-start justify-between gap-4 rounded-xl bg-card p-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-[17px] font-semibold text-foreground">
              {availableCount.toLocaleString()} {availableLabel} ready
            </p>
            <p className="mt-1 text-[15px] text-muted-foreground">
              You can save any pick to one of your private playlists while it plays.
            </p>
            {source === "songs" && (
              <p className="mt-1 text-[15px] text-muted-foreground">
                Clips under one minute are skipped automatically.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onStart}
            disabled={availableCount === 0}
            data-feature-hint="adventure-start"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] group relative gap-2 overflow-hidden duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            <Shuffle
              aria-hidden
              className="relative size-4 transition-transform duration-300 group-hover:rotate-6"
              strokeWidth={2.3}
            />
            Start random pick
          </button>
        </div>
        <AdventureSetupFeatureHints />
      </div>
    </main>
  );
}

function AdventureSessionPlayer({
  session,
  playlists,
  heartedSongKeys,
  isSignedIn,
  onRestart,
  onTrackPlay,
  recentlyPlayed,
  onPlayRecentlyPlayed,
  onClearRecentlyPlayed,
  initialPlaybackSettings,
}: {
  session: AdventureSession;
  playlists: PlaylistSummary[];
  heartedSongKeys: string[];
  isSignedIn: boolean;
  onRestart: () => void;
  onTrackPlay: (track: PlaylistTrack) => void;
  recentlyPlayed: PlaylistTrack[];
  onPlayRecentlyPlayed: (track: PlaylistTrack) => void;
  onClearRecentlyPlayed: () => void;
  initialPlaybackSettings: PlaybackSettings;
}) {
  const [currentTrack, setCurrentTrack] = useState<PlaylistTrack | null>(session.tracks[0] ?? null);
  const [showRecentlyPlayed, setShowRecentlyPlayed] = useState(false);
  const handleCurrentTrackChange = useCallback((track: PlaylistTrack) => {
    setCurrentTrack(track);
  }, []);

  const currentItem = currentTrack?.songIndex === null
    ? currentTrack
      ? { kind: "video" as const, performanceVideoId: currentTrack.performanceVideoId }
      : null
    : currentTrack
      ? {
          kind: "song" as const,
          performanceVideoId: currentTrack.performanceVideoId,
          songIndex: currentTrack.songIndex,
        }
      : null;
  const compatiblePlaylists = playlists.filter((playlist) => playlist.type === session.source);

  return (
    <main className="px-4 pt-6 pb-16 md:px-6 xl:px-10">
      <div>
        <PlaylistPlayer
          tracks={session.tracks}
          placeName={`queue:${session.id}`}
          playlistType={session.source}
          selectedIndex={null}
          onSelectionConsumed={() => undefined}
          onlySongMode={session.mode === "song-only"}
          onCurrentTrackChange={handleCurrentTrackChange}
          onTrackPlay={onTrackPlay}
          initialPlaybackSettings={initialPlaybackSettings}
          isSignedIn={isSignedIn}
          initialHeartedSongKeys={heartedSongKeys}
          songHeartReturnPath="/random-pick"
          playButtonHintTarget="adventure-play"
          sidebarHeader={
            <div>
              <div className="text-[16px] font-semibold text-muted-foreground">
                Random pick · {sourceLabel(session.source)} · {modeLabel(session.mode)}
              </div>
            </div>
          }
        />
        <AdventurePlayFeatureHints />

        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRecentlyPlayed((isOpen) => !isOpen)}
            aria-expanded={showRecentlyPlayed}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-[17px] font-semibold transition-colors ${showRecentlyPlayed ? "bg-primary text-primary-foreground" : "bg-foreground/10 hover:bg-foreground/20"}`}
          >
            <History aria-hidden className="size-4" />
            Recently played
            {recentlyPlayed.length > 0 && (
              <span className="font-mono opacity-70">
                {recentlyPlayed.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20"
          >
            Change settings
          </button>
          {currentItem && (
            <div className="shrink-0">
              <AddToPlaylistButton
                item={currentItem}
                playlists={compatiblePlaylists}
                isSignedIn={isSignedIn}
                returnPath="/random-pick"
              />
            </div>
          )}
        </div>

        {showRecentlyPlayed && (
          <RecentlyPlayedPanel
            tracks={recentlyPlayed}
            onPlay={onPlayRecentlyPlayed}
            onClear={onClearRecentlyPlayed}
            onClose={() => setShowRecentlyPlayed(false)}
          />
        )}
      </div>
    </main>
  );
}

export function AdventureExperience({
  songOptions,
  videoOptions,
  playlists,
  heartedSongKeys,
  isSignedIn,
  initialPlaybackSettings,
}: {
  songOptions: PlaylistSongOption[];
  videoOptions: PlaylistVideoOption[];
  playlists: PlaylistSummary[];
  heartedSongKeys: string[];
  isSignedIn: boolean;
  initialPlaybackSettings: PlaybackSettings;
}) {
  const [source, setSource] = useState<AdventureSource>("songs");
  const [mode, setMode] = useState<AdventureMode>("song-only");
  const [session, setSession] = useState<AdventureSession | null>(null);
  const { tracks: recentlyPlayed, addTrack, clearTracks } = useRecentlyPlayed();
  const placeRef = useRef<PagePlace | null>(null);
  const rollableSongOptions = filterAdventureSongOptions(songOptions);
  // Bring back the same shuffled queue after a refresh or Back.
  useEffect(() => {
    if (placeRef.current) return;
    placeRef.current = openPagePlace("random-pick");
    const saved = parseSavedAdventure(placeRef.current.read());
    if (!saved) return;
    setSource(saved.source);
    setMode(saved.mode);
    if (!saved.queue || !saved.id) return;
    const options = saved.source === "songs" ? makeSongTracks(songOptions) : makeVideoTracks(videoOptions, saved.mode);
    const trackByKey = new Map(options.map((track) => [playlistTrackKey(track), track]));
    const tracks = saved.queue.flatMap((key) => trackByKey.get(key) ?? []);
    if (tracks.length > 0) setSession({ id: saved.id, source: saved.source, mode: saved.mode, tracks });
  }, [songOptions, videoOptions]);

  function remember(next: { id?: string; source: AdventureSource; mode: AdventureMode; tracks?: PlaylistTrack[] }) {
    placeRef.current?.save({ id: next.id ?? null, source: next.source, mode: next.mode, queue: next.tracks?.map(playlistTrackKey) ?? null } satisfies SavedAdventure);
  }

  function openSession(next: Omit<AdventureSession, "id">) {
    const opened = { ...next, id: crypto.randomUUID() };
    setSession(opened);
    remember(opened);
  }

  function startAdventure() {
    const tracks = source === "songs"
      ? makeSongTracks(rollableSongOptions)
      : makeVideoTracks(videoOptions, mode);
    if (tracks.length === 0) return;
    trackEvent({ eventName: "adventure_started", source, adventureMode: mode });
    openSession({ source, mode, tracks: shuffle(tracks) });
  }

  function playRecentlyPlayed(track: PlaylistTrack) {
    const source = track.songIndex === null ? "videos" : "songs";
    openSession({
      source,
      mode: source === "videos" ? "normal" : "song-only",
      tracks: [{ ...track, index: 1, position: 1 }],
    });
  }

  if (session) {
    return (
      <AdventureSessionPlayer
        key={session.id}
        session={session}
        playlists={playlists}
        heartedSongKeys={heartedSongKeys}
        isSignedIn={isSignedIn}
        onRestart={() => {
          setSession(null);
          remember({ source, mode });
        }}
        onTrackPlay={addTrack}
        recentlyPlayed={recentlyPlayed}
        onPlayRecentlyPlayed={playRecentlyPlayed}
        onClearRecentlyPlayed={clearTracks}
        initialPlaybackSettings={initialPlaybackSettings}
      />
    );
  }

  return (
    <AdventureSetup
      songOptions={rollableSongOptions}
      videoOptions={videoOptions}
      source={source}
      mode={mode}
      onSourceChange={(next) => {
        setSource(next);
        remember({ source: next, mode });
      }}
      onModeChange={(next) => {
        setMode(next);
        remember({ source, mode: next });
      }}
      onStart={startAdventure}
      recentlyPlayed={recentlyPlayed}
      onPlayRecentlyPlayed={playRecentlyPlayed}
      onClearRecentlyPlayed={clearTracks}
    />
  );
}
