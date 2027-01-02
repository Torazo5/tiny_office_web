"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useActionState } from "react";
import { Waveform } from "@/components/waveform";
import { RevisionVideoPlayer } from "@/components/revision-video-player";
import {
  resolveTruthRequest,
  saveGroundTruthAction,
  submitListeningPreset,
  submitTruthRequest,
  type ReviewActionState,
} from "@/app/review/actions";
import type { Performance, PerformanceCutVariant, TimelineDraftSong, TruthRequestSummary } from "@/lib/types";
import {
  applyTimelineRequestDecisions,
  createTimelineDraft,
  formatTimeInput,
  parseTimeInput,
  TIMELINE_NUDGE_SECONDS,
  type TimelineRequestDecision,
} from "@/lib/review-utils";
import { formatTime } from "@/lib/format";
import { useDraft } from "@/lib/use-draft";
import { TimelineFeatureHints } from "@/components/feature-hints";

type EditableSong = {
  index: number;
  title: string;
  baseTitle: string;
  baseStart: number;
  baseEnd: number;
  baseConfirmed: boolean;
  clipStart: string;
  clipEnd: string;
  confirmed: boolean;
  isNew: boolean;
  removed: boolean;
};

function toEditableSongs(performance: Performance, initialDraft?: TimelineDraftSong[]): EditableSong[] {
  const draft = initialDraft ?? createTimelineDraft(performance.songs);
  const draftByIndex = new Map(draft.map((song) => [song.songIndex, song]));
  const songs: EditableSong[] = performance.songs.map((song) => {
    const draft = draftByIndex.get(song.index);
    return {
      index: song.index,
      title: draft?.title ?? song.title,
      baseTitle: song.title,
      baseStart: song.clipStart,
      baseEnd: song.clipEnd,
      baseConfirmed: !song.suspect,
      clipStart: formatTimeInput(draft?.clipStart ?? song.clipStart),
      clipEnd: formatTimeInput(draft?.clipEnd ?? song.clipEnd),
      confirmed: draft?.confirmed ?? !song.suspect,
      isNew: false,
      removed: Boolean(initialDraft && !draft),
    };
  });

  return [
    ...songs,
    ...draft
      .filter((song) => !performance.songs.some((candidate) => candidate.index === song.songIndex))
      .map((song): EditableSong => ({
        index: song.songIndex,
        title: song.title,
        baseTitle: song.title,
        baseStart: song.clipStart,
        baseEnd: song.clipEnd,
        baseConfirmed: song.confirmed,
        clipStart: formatTimeInput(song.clipStart),
        clipEnd: formatTimeInput(song.clipEnd),
        confirmed: song.confirmed,
        isNew: true,
        removed: false,
      })),
  ];
}

/** Edits made against a timeline that has since changed are ignored, not applied to the new one. */
function readEdits(saved: string | null, officialKey: string): EditableSong[] | null {
  if (!saved) return null;
  try {
    const edits = JSON.parse(saved) as { officialKey?: string; songs?: EditableSong[] };
    return edits.officialKey === officialKey && Array.isArray(edits.songs) ? edits.songs : null;
  } catch {
    return null;
  }
}

function actionMessage(...states: Array<ReviewActionState>) {
  return states.find((state) => state?.error || state?.success) ?? null;
}

function formatSignedTime(delta: number) {
  const rounded = Math.round(delta);
  if (rounded === 0) return "no change";
  return `${rounded > 0 ? "+" : "−"}${formatTime(Math.abs(rounded))}`;
}

export function RevisionEditor({
  performance,
  variant,
  userId,
  isAdmin,
  request,
  initialDraft,
}: {
  performance: Performance;
  variant: PerformanceCutVariant;
  userId: string | null;
  isAdmin: boolean;
  request?: TruthRequestSummary | null;
  initialDraft?: TimelineDraftSong[];
}) {
  const isSignedIn = userId !== null;
  const officialSongs = useMemo(() => toEditableSongs(performance, initialDraft), [initialDraft, performance]);
  // Edits are kept for this tab, so a refresh does not throw away careful work.
  const [savedDraft, setSavedDraft] = useDraft(
    `revision:${userId ?? "signed-out"}:${performance.videoId}:${variant.key}`,
  );
  // Reviewing a request is different: its accept/keep choices are not saved, and
  // bringing back edits without them could approve something by mistake.
  const [requestEdits, setRequestEdits] = useState<string | null>(null);
  const [savedEdits, setSavedEdits] = request ? [requestEdits, setRequestEdits] : [savedDraft, setSavedDraft];
  const officialKey = JSON.stringify(officialSongs);
  const editedSongs = useMemo(() => readEdits(savedEdits, officialKey), [officialKey, savedEdits]);
  const songs = editedSongs ?? officialSongs;
  function setSongs(update: (current: EditableSong[]) => EditableSong[]) {
    setSavedEdits(JSON.stringify({ officialKey, songs: update(songs) }));
  }
  const [currentIndex, setCurrentIndex] = useState(0);
  const [presetState, presetAction, presetPending] = useActionState<ReviewActionState, FormData>(submitListeningPreset, null);
  const [truthState, truthAction, truthPending] = useActionState<ReviewActionState, FormData>(submitTruthRequest, null);
  const [saveState, saveAction, savePending] = useActionState<ReviewActionState, FormData>(saveGroundTruthAction, null);
  const [resolveState, resolveAction, resolvePending] = useActionState<ReviewActionState, FormData>(resolveTruthRequest, null);
  const resolveDecisionRef = useRef<HTMLInputElement>(null);
  const [requestDecisions, setRequestDecisions] = useState<Record<number, TimelineRequestDecision>>(() => {
    const indices = new Set([
      ...performance.songs.map((item) => item.index),
      ...(initialDraft ?? []).map((item) => item.songIndex),
    ]);
    const proposedIndexes = new Set((initialDraft ?? []).map((item) => item.songIndex));
    return Object.fromEntries([...indices].map((index) => [
      index,
      performance.songs.some((item) => item.index === index) && !proposedIndexes.has(index)
        ? "keep"
        : "accept",
    ])) as Record<number, TimelineRequestDecision>;
  });

  const song = songs[currentIndex] ?? songs[0];
  const currentStart = parseTimeInput(song?.clipStart ?? "") ?? song?.baseStart ?? 0;
  const currentEnd = parseTimeInput(song?.clipEnd ?? "") ?? song?.baseEnd ?? 0;
  const proposedDraft = useMemo<TimelineDraftSong[]>(
    () => songs.filter((item) => !item.removed).map((item) => ({
      songIndex: item.index,
      title: item.title.trim(),
      clipStart: parseTimeInput(item.clipStart) ?? Number.NaN,
      clipEnd: parseTimeInput(item.clipEnd) ?? Number.NaN,
      confirmed: item.confirmed,
    })),
    [songs],
  );
  const requestDraft = useMemo(
    () => request?.status === "pending"
      ? applyTimelineRequestDecisions(performance.songs, proposedDraft, requestDecisions)
      : proposedDraft,
    [performance.songs, proposedDraft, request?.status, requestDecisions],
  );
  const draftJson = JSON.stringify(requestDraft);
  const message = actionMessage(presetState, truthState, saveState, resolveState);
  const isPending = presetPending || truthPending || savePending || resolvePending;
  const requestComparison = useMemo(() => {
    if (!request) return null;
    const draftByIndex = new Map(proposedDraft.map((item) => [item.songIndex, item]));
    const groundTruthByIndex = new Map(performance.songs.map((item) => [item.index, item]));
    const indices = [...new Set([...performance.songs.map((item) => item.index), ...proposedDraft.map((item) => item.songIndex)])].sort((a, b) => a - b);
    return indices.map((index) => {
      const groundTruthSong = groundTruthByIndex.get(index);
      const proposed = draftByIndex.get(index);
      const currentStart = groundTruthSong?.clipStart ?? null;
      const currentEnd = groundTruthSong?.clipEnd ?? null;
      const proposedStart = proposed && Number.isFinite(proposed.clipStart) ? proposed.clipStart : null;
      const proposedEnd = proposed && Number.isFinite(proposed.clipEnd) ? proposed.clipEnd : null;
      const currentConfirmed = groundTruthSong ? !groundTruthSong.suspect : null;
      const proposedConfirmed = proposed?.confirmed ?? null;
      return {
        index,
        currentTitle: groundTruthSong?.title ?? null,
        proposedTitle: proposed?.title ?? null,
        currentStart,
        currentEnd,
        proposedStart,
        proposedEnd,
        currentConfirmed,
        proposedConfirmed,
        changed:
          Boolean(groundTruthSong) !== Boolean(proposed) ||
          groundTruthSong?.title !== proposed?.title ||
          currentStart !== proposedStart ||
          currentEnd !== proposedEnd ||
          currentConfirmed !== proposedConfirmed,
      };
    });
  }, [performance.songs, proposedDraft, request]);
  const changedRequestCount = requestComparison?.filter((item) => item.changed).length ?? 0;
  const acceptedRequestCount = requestComparison?.filter((item) => {
    if (!item.changed) return false;
    if (item.currentTitle && !item.proposedTitle) return requestDecisions[item.index] === "remove";
    return requestDecisions[item.index] !== "keep";
  }).length ?? 0;
  const explicitlyRemovedSongIndexes = request?.status === "pending"
    ? requestComparison
      ?.filter((item) => item.currentTitle && !item.proposedTitle && requestDecisions[item.index] === "remove")
      .map((item) => item.index) ?? []
    : songs.filter((item) => item.removed && !item.isNew).map((item) => item.index);

  function markRequestChangeAsAccepted(index: number) {
    if (request?.status !== "pending") return;
    setRequestDecisions((current) => current[index] === "keep" ? { ...current, [index]: "accept" } : current);
  }

  function updateSong(index: number, field: "clipStart" | "clipEnd", value: string) {
    markRequestChangeAsAccepted(index);
    setSongs((current) => current.map((item) => item.index === index ? { ...item, [field]: value } : item));
  }

  function updateTitle(index: number, title: string) {
    markRequestChangeAsAccepted(index);
    setSongs((current) => current.map((item) => item.index === index ? { ...item, title } : item));
  }

  function updateConfirmation(index: number, confirmed: boolean) {
    markRequestChangeAsAccepted(index);
    setSongs((current) => current.map((item) => item.index === index ? { ...item, confirmed } : item));
  }

  function addSong() {
    const existingIndexes = songs.map((item) => item.index);
    const nextIndex = Math.max(0, ...existingIndexes, ...performance.songs.map((item) => item.index)) + 1;
    const source = song && !song.removed ? song : songs.find((item) => !item.removed);
    const start = source ? parseTimeInput(source.clipStart) ?? source.baseStart : 0;
    const end = source ? parseTimeInput(source.clipEnd) ?? source.baseEnd : performance.duration;
    setSongs((current) => [
      ...current,
      {
        index: nextIndex,
        title: "New song",
        baseTitle: "New song",
        baseStart: start,
        baseEnd: Math.max(start + 1, end),
        baseConfirmed: false,
        clipStart: formatTimeInput(start),
        clipEnd: formatTimeInput(Math.max(start + 1, end)),
        confirmed: false,
        isNew: true,
        removed: false,
      },
    ]);
    setCurrentIndex(songs.length);
  }

  function setSongRemoved(index: number, removed: boolean) {
    if (request?.status === "pending") {
      setRequestDecisions((current) => ({ ...current, [index]: removed ? "remove" : "accept" }));
    }
    setSongs((current) => current.map((item) => item.index === index ? { ...item, removed } : item));
  }

  function nudge(field: "clipStart" | "clipEnd", delta: number) {
    if (!song) return;
    const value = Math.max(0, Math.min(performance.duration, (field === "clipStart" ? currentStart : currentEnd) + delta));
    updateSong(song.index, field, formatTimeInput(value));
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">{performance.artist}</h1>
          <p className="text-[16px] text-muted-foreground">
            {isAdmin
              ? request
                ? `Reviewing a ${variant.name} main-truth request from ${request.requesterName}`
                : `Editing ${variant.name} main truth directly`
              : `Editing the ${variant.name} ground truth. Changes apply only to this timeline.`}
          </p>
        </div>
        <Link
          href={isAdmin ? "/review" : `/video/${performance.videoId}`}
          className="rounded-lg border border-border px-3.5 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground"
        >
          {isAdmin ? "Admin dashboard" : "Back to performance"}
        </Link>
      </div>

      <section className="mb-5 rounded-[10px] bg-card px-4 py-3">
        <div className="text-[15px] font-semibold text-primary">Editing ground truth: {variant.name}</div>
        <p className="mt-1 text-[15px] text-muted-foreground">{variant.description}</p>
        <Link href={`/review/${performance.videoId}`} className="mt-2 inline-block text-[15px] font-medium text-primary underline underline-offset-4 hover:text-foreground">Choose a different timeline</Link>
      </section>

      <div className="mb-4 flex justify-end gap-2">
        {editedSongs && !request && (
          <button
            type="button"
            onClick={() => {
              setSavedEdits(null);
              setCurrentIndex(0);
            }}
            className="rounded-lg border border-border px-3.5 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground"
          >
            Discard my edits
          </button>
        )}
        <div className="group relative">
          <button
            type="button"
            onClick={addSong}
            className="rounded-lg bg-card px-3.5 py-2 text-[15px] font-semibold text-primary hover:bg-primary/10"
            aria-describedby="add-song-hint"
          >
            + Add song
          </button>
          <div
            id="add-song-hint"
            role="tooltip"
            className="pointer-events-none absolute right-0 top-full z-10 mt-2 w-64 rounded-lg bg-card p-3 text-[14px] leading-relaxed text-muted-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          >
            Want to split a song? Add a song, then adjust its timestamps to define the two parts.
          </div>
        </div>
      </div>

      {isAdmin && requestComparison && (
        <section className="mb-5 overflow-hidden rounded-[10px] bg-card">
          <div className="border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-[25px] leading-tight font-extrabold">Request comparison</h2>
                <p className="mt-1 text-[15px] text-muted-foreground">
                  Current ground truth versus the requested timeline. Choose which changes to apply, keep the current value, or edit the proposed values below.
                </p>
              </div>
              <span className="font-mono text-[14px] text-muted-foreground">
                {acceptedRequestCount} of {changedRequestCount} changes selected
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead className="bg-background/50 font-mono text-[14px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Song</th>
                  <th className="px-4 py-2.5 font-semibold">Current ground truth</th>
                  <th className="px-4 py-2.5 font-semibold">Request / proposed</th>
                  <th className="px-4 py-2.5 font-semibold">Difference</th>
                </tr>
              </thead>
              <tbody>
                {requestComparison.map((item) => (
                  <tr key={item.index} className={`border-t border-border ${item.changed ? "bg-primary/[0.04]" : ""}`}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono text-[14px] text-muted-foreground">{item.index}</div>
                      <div className={`mt-0.5 max-w-[190px] text-[15px] font-medium ${!item.proposedTitle ? "text-muted-foreground line-through" : !item.currentTitle ? "text-primary" : "text-foreground"}`}>
                        {item.proposedTitle ?? item.currentTitle ?? "Untitled song"}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[14px] text-muted-foreground">
                      {item.currentStart !== null && item.currentEnd !== null ? (
                        <>
                          <div>{formatTime(item.currentStart)} → {formatTime(item.currentEnd)}</div>
                          <div className={`mt-1 font-sans text-[14px] ${item.currentConfirmed ? "text-success" : "text-primary"}`}>
                            {item.currentConfirmed ? "Confirmed" : "Unconfirmed"}
                          </div>
                        </>
                      ) : (
                        <span className="font-sans text-[14px] text-primary">Added in request</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[14px] text-foreground">
                      {item.proposedStart !== null && item.proposedEnd !== null ? (
                        <>
                          <div>{formatTime(item.proposedStart)} → {formatTime(item.proposedEnd)}</div>
                          <div className={`mt-1 font-sans text-[14px] ${item.proposedConfirmed ? "text-success" : "text-primary"}`}>
                            {item.proposedConfirmed ? "Confirmed" : "Unconfirmed"}
                          </div>
                        </>
                      ) : (
                        <span className="font-sans text-[14px] text-primary">Removed in request</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[14px] text-muted-foreground">
                      {!item.changed && <div className="font-sans text-[14px] text-success">unchanged</div>}
                      {item.currentStart !== null && item.proposedStart !== null && item.changed && (
                        <div>start {formatSignedTime(item.proposedStart - item.currentStart)}</div>
                      )}
                      {item.currentEnd !== null && item.proposedEnd !== null && item.changed && (
                        <div className="mt-1">end {formatSignedTime(item.proposedEnd - item.currentEnd)}</div>
                      )}
                      {item.currentTitle !== item.proposedTitle && item.currentTitle !== null && item.proposedTitle !== null && (
                        <div className="mt-1 font-sans text-primary">title changed</div>
                      )}
                      {!item.currentTitle && item.proposedTitle && <div className="font-sans text-primary">song added</div>}
                      {item.currentTitle && !item.proposedTitle && <div className="font-sans text-primary">song removed</div>}
                      {item.currentConfirmed !== item.proposedConfirmed && (
                        <div className="mt-1 font-sans text-primary">
                          status changed
                        </div>
                      )}
                      {item.changed && request?.status === "pending" && (
                        <div className="mt-3 flex flex-wrap gap-1.5 font-sans" role="group" aria-label={`Decision for song ${item.index}`}>
                          <button
                            type="button"
                            onClick={() => setRequestDecisions((current) => ({ ...current, [item.index]: item.currentTitle && !item.proposedTitle ? "remove" : "accept" }))}
                            aria-pressed={item.currentTitle && !item.proposedTitle ? requestDecisions[item.index] === "remove" : requestDecisions[item.index] !== "keep"}
                            className={`rounded-md border px-2 py-1 text-[14px] font-medium ${item.currentTitle && !item.proposedTitle ? requestDecisions[item.index] === "remove" : requestDecisions[item.index] !== "keep" ? "border-success/60 bg-success/10 text-success" : "border-input text-muted-foreground hover:text-foreground"}`}
                          >
                            {item.currentTitle && !item.proposedTitle ? "Remove song" : "Apply request"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRequestDecisions((current) => ({ ...current, [item.index]: "keep" }))}
                            aria-pressed={requestDecisions[item.index] === "keep"}
                            className={`rounded-md border px-2 py-1 text-[14px] font-medium ${requestDecisions[item.index] === "keep" ? "border-primary/60 bg-primary/10 text-primary" : "border-input text-muted-foreground hover:text-foreground"}`}
                          >
                            Keep current
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div data-feature-hint="timeline-song-picker" className="mb-4 flex gap-2 overflow-x-auto rounded-lg border-b border-border pb-2">
        {songs.map((item, index) => {
          const changed =
            item.title !== item.baseTitle ||
            item.clipStart !== formatTimeInput(item.baseStart) ||
            item.clipEnd !== formatTimeInput(item.baseEnd) ||
            item.confirmed !== item.baseConfirmed ||
            item.removed ||
            item.isNew;
          return (
            <button
              key={item.index}
              type="button"
              onClick={() => setCurrentIndex(index)}
              className={`shrink-0 rounded-lg px-3 py-2 text-left text-[15px] ${
                index === currentIndex ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60"
              }`}
            >
              <span className="font-mono">{item.index}</span> {item.title} {item.removed && <span className="text-[14px] text-primary">(removed)</span>}
              {changed && <span className="ml-1 text-primary">●</span>}
            </button>
          );
        })}
      </div>

      {song && !song.removed && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
          <RevisionVideoPlayer
            videoId={performance.videoId}
            songKey={`${performance.videoId}:${song.index}`}
            songTitle={song.title}
            clipStart={currentStart}
            clipEnd={currentEnd}
            duration={performance.duration}
          />

          <div data-feature-hint="timeline-boundaries" className="rounded-[10px] bg-card p-5">
            <div className="flex items-end justify-between gap-3">
              <label className="min-w-0 flex-1 text-[15px] font-medium text-muted-foreground">
                Song title
                <input
                  value={song.title}
                  onChange={(event) => updateTitle(song.index, event.target.value)}
                  maxLength={200}
                  aria-label={`${song.title} title`}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-[18px] font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </label>
              <button
                type="button"
                onClick={() => setSongRemoved(song.index, true)}
                className="shrink-0 rounded-lg border border-primary/40 px-3 py-2 text-[15px] font-medium text-primary hover:bg-primary/5"
              >
                Remove song
              </button>
            </div>
            <div className="font-mono text-[15px] text-muted-foreground mb-4.5">
              current clip {formatTime(currentStart)} &ndash; {formatTime(currentEnd)}
            </div>

            {isAdmin && (
              <div className="mb-4 rounded-lg border border-border bg-background/50 p-3">
                <div className="text-[15px] font-semibold text-foreground">Boundary status</div>
                <p className="mt-1 text-[14px] text-muted-foreground">
                  Mark this boundary confirmed only when you trust both timestamps.
                </p>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`${song.title} boundary status`}>
                  <button
                    type="button"
                    aria-pressed={song.confirmed}
                    onClick={() => updateConfirmation(song.index, true)}
                    className={`rounded-lg border px-3 py-1.5 text-[15px] font-medium ${song.confirmed ? "border-success/60 bg-success/10 text-success" : "border-input text-muted-foreground hover:text-foreground"}`}
                  >
                    Confirmed
                  </button>
                  <button
                    type="button"
                    aria-pressed={!song.confirmed}
                    onClick={() => updateConfirmation(song.index, false)}
                    className={`rounded-lg border px-3 py-1.5 text-[15px] font-medium ${!song.confirmed ? "border-primary/60 bg-primary/10 text-primary" : "border-input text-muted-foreground hover:text-foreground"}`}
                  >
                    Unconfirmed
                  </button>
                </div>
              </div>
            )}

            <Waveform durationSec={performance.duration} clipStart={currentStart} clipEnd={currentEnd} />
            <div className="flex justify-between mt-1.5 font-mono text-[14px] text-muted-foreground/70">
              <span>0:00</span>
              <span>{formatTime(performance.duration)}</span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-[15px] font-medium text-muted-foreground">
                Start time
                <input
                  value={song.clipStart}
                  onChange={(event) => updateSong(song.index, "clipStart", event.target.value)}
                  inputMode="decimal"
                  aria-label={`${song.title} start time`}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-[17px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </label>
              <label className="text-[15px] font-medium text-muted-foreground">
                End time
                <input
                  value={song.clipEnd}
                  onChange={(event) => updateSong(song.index, "clipEnd", event.target.value)}
                  inputMode="decimal"
                  aria-label={`${song.title} end time`}
                  className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-[17px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => nudge("clipStart", -TIMELINE_NUDGE_SECONDS)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">Start −5s</button>
              <button type="button" onClick={() => nudge("clipStart", TIMELINE_NUDGE_SECONDS)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">Start +5s</button>
              <button type="button" onClick={() => nudge("clipEnd", -TIMELINE_NUDGE_SECONDS)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">End −5s</button>
              <button type="button" onClick={() => nudge("clipEnd", TIMELINE_NUDGE_SECONDS)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">End +5s</button>
            </div>
          </div>
        </div>
      )}

      {song?.removed && (
        <div className="rounded-[10px] bg-card p-5">
          <div className="text-[18px] font-semibold text-foreground">{song.title}</div>
          <p className="mt-1 text-[15px] text-muted-foreground">This song is removed from the revision and will not be included when it is submitted.</p>
          <button
            type="button"
            onClick={() => setSongRemoved(song.index, false)}
            className="mt-4 rounded-lg border border-border px-3.5 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground"
          >
            Restore song
          </button>
        </div>
      )}

      <div className="mt-4 flex justify-between">
        <button type="button" onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))} disabled={currentIndex === 0} className="rounded-lg border border-border px-3.5 py-2 text-[16px] text-muted-foreground disabled:opacity-40">← Previous song</button>
        <button type="button" onClick={() => setCurrentIndex(Math.min(songs.length - 1, currentIndex + 1))} disabled={songs.length === 0 || currentIndex >= songs.length - 1} className="rounded-lg border border-border px-3.5 py-2 text-[16px] text-muted-foreground disabled:opacity-40">Next song →</button>
      </div>

      <form className="mt-5 border-t border-border pt-5">
        <input type="hidden" name="performance_video_id" value={performance.videoId} />
        <input type="hidden" name="variant_key" value={variant.key} />
        <input type="hidden" name="draft" value={draftJson} />
        <input type="hidden" name="removed_song_indexes" value={JSON.stringify(explicitlyRemovedSongIndexes)} />
        {request && <input type="hidden" name="request_id" value={request.id} />}
        {isAdmin && request?.status === "pending" && (
          <input ref={resolveDecisionRef} type="hidden" name="decision" defaultValue="approve" />
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {!isAdmin && (
            <label className="text-[15px] font-medium text-muted-foreground">
              Preset name
              <input name="preset_name" placeholder="My extended endings" maxLength={80} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-[17px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
            </label>
          )}
          <label className="text-[15px] font-medium text-muted-foreground">
            {isAdmin ? "Resolution note" : "Note (optional)"}
            <input name={isAdmin ? "resolution_note" : "note"} maxLength={1000} placeholder={isAdmin ? "What changed?" : "Why this timeline works for you"} className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-2.5 text-[17px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
          </label>
        </div>

        {!isAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isSignedIn ? (
              <>
                <button formAction={presetAction} type="submit" disabled={isPending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20 disabled:opacity-60">{presetPending ? "Publishing…" : `Publish ${variant.name} preset`}</button>
                <button formAction={truthAction} type="submit" disabled={isPending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:opacity-60">{truthPending ? "Sending…" : `Submit ${variant.name} correction`}</button>
              </>
            ) : (
              <Link href={`/login?next=${encodeURIComponent(`/review/${performance.videoId}`)}`} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]">Sign in to submit</Link>
            )}
          </div>
        )}

        {isAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {request ? (
              request.status === "pending" ? (
                <>
                  <button formAction={resolveAction} type="submit" onClick={() => { if (resolveDecisionRef.current) resolveDecisionRef.current.value = "approve"; }} disabled={isPending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:opacity-60">{resolvePending ? "Applying…" : "Apply selected changes"}</button>
                  <button formAction={resolveAction} type="submit" onClick={() => { if (resolveDecisionRef.current) resolveDecisionRef.current.value = "reject"; }} disabled={isPending} className="rounded-lg border border-primary/50 px-3.5 py-2 text-[16px] font-medium text-primary disabled:opacity-60">Reject request</button>
                </>
              ) : (
                <span className="font-mono text-[14px] text-muted-foreground">Request already {request.status}</span>
              )
            ) : (
              <button formAction={saveAction} type="submit" disabled={isPending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:opacity-60">{savePending ? "Saving…" : "Save as main truth"}</button>
            )}
          </div>
        )}
        {message?.error && <p className="mt-3 text-[17px] text-destructive">{message.error}</p>}
        {message?.success && <p className="mt-3 text-[17px] text-success">{message.success}</p>}
      </form>

      {!isAdmin && (
        <div className="mt-8 border-t border-border pt-4">
          <div className="text-[15px] font-semibold text-muted-foreground">Admin access</div>
          <p className="mt-1 text-[15px] text-muted-foreground">Admins can review requests and update main truth from the dashboard.</p>
          <Link href={`/review/${performance.videoId}?admin=1`} className="mt-2 inline-block text-[15px] font-medium text-primary underline underline-offset-4 hover:text-foreground">I am an admin →</Link>
        </div>
      )}
      <TimelineFeatureHints />
    </div>
  );
}
