"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SlidersHorizontal } from "lucide-react";
import { savePlaybackDefaults } from "@/app/profile/actions";
import { useCoveredPage } from "@/lib/site-playback";
import {
  matchingPlaybackPresetId,
  PLAYBACK_PRESETS,
  normalizePlaybackSettings,
  type PlaybackSettings,
} from "@/lib/playback-settings";

function secondsLabel(value: number) {
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}s`;
}

export function PlaybackCustomizer({
  settings,
  onSettingsChange,
  isSignedIn,
  hasAudienceCut = false,
  hasSummary = true,
}: {
  settings: PlaybackSettings;
  onSettingsChange: (settings: PlaybackSettings) => void;
  isSignedIn: boolean;
  /** For playlists. The site player has its own Only songs switch instead. */
  hasAudienceCut?: boolean;
  /** Without it, this is one button to put beside others. */
  hasSummary?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [confirmDefault, setConfirmDefault] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [message, setMessage] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  useCoveredPage(open);
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    const closeWithKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" && dialogRef.current) {
        const controls = [...dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
        const isAtEdge = !dialogRef.current.contains(document.activeElement)
          || document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))
          || (event.shiftKey && document.activeElement === dialogRef.current);
        if (!isAtEdge) return;
        event.preventDefault();
        controls.at(event.shiftKey ? -1 : 0)?.focus();
      }
      if (event.key !== "Escape") return;
      setOpen(false);
      setConfirmDefault(false);
    };
    document.addEventListener("keydown", closeWithKey);
    return () => {
      document.removeEventListener("keydown", closeWithKey);
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);
  const selectedPresetId = matchingPlaybackPresetId(draft);

  function apply() {
    const next = normalizePlaybackSettings(draft);
    onSettingsChange(next);
    if (isSignedIn) setConfirmDefault(true);
    else {
      setOpen(false);
      setMessage("Applied for this session.");
    }
  }

  function close() {
    setOpen(false);
    setConfirmDefault(false);
  }

  function saveAsDefault() {
    const next = normalizePlaybackSettings(draft);
    close();
    startSaving(async () => {
      const result = await savePlaybackDefaults(next);
      if ("error" in result) {
        setMessage(result.error ?? "Could not save playback defaults. Try again.");
        return;
      }
      setMessage("Applied and saved as your account default.");
    });
  }

  return (
    <div className={hasSummary ? "mt-3" : ""}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => {
            setDraft(settings);
            setConfirmDefault(false);
            setOpen(true);
          }}
          data-feature-hint="playback-settings"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-foreground/10 px-3.5 text-[17px] font-semibold transition-colors hover:bg-foreground/20"
        >
          <SlidersHorizontal aria-hidden size={18} />
          Gaps and fades
        </button>
        {hasSummary && <p className="font-mono text-[15px] text-muted-foreground">
          {secondsLabel(settings.gapSeconds)} gap · {secondsLabel(settings.fadeOutSeconds)} out · {secondsLabel(settings.fadeInSeconds)} in · built-in fades {settings.builtInFade ? "on" : "off"}
        </p>}
      </div>
      {message && <p className="mt-2 text-[16px] text-success">{message}</p>}

      {open && (
        <div className="fixed top-0 right-(--player-bar-width) bottom-(--player-bar-height) left-0 z-70 flex items-end bg-black/70 p-3 sm:items-center sm:justify-center" role="presentation">
          <section
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="playback-customizer-title"
            className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl bg-card p-4 shadow-2xl outline-none sm:p-5"
          >
            {confirmDefault ? (
              <div>
                <h2 id="playback-customizer-title" className="text-[25px] leading-tight font-extrabold">Make this your default?</h2>
                <p className="mt-2 text-[16px] leading-relaxed text-muted-foreground">
                  These settings are already applied here. Save them to your account to start this way everywhere.
                </p>
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={close} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">
                    Keep for now
                  </button>
                  <button type="button" onClick={saveAsDefault} disabled={isSaving} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:opacity-60">
                    {isSaving ? "Saving…" : "Save as default"}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="playback-customizer-title" className="text-[25px] leading-tight font-extrabold">Customize playback</h2>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">What happens between two songs.</p>
                  </div>
                  <button type="button" onClick={close} className="rounded-md px-2 py-1 text-[15px] text-muted-foreground hover:text-foreground" aria-label="Close playback customization">Close</button>
                </div>
                <div className="mt-5 grid gap-2 sm:grid-cols-3">
                  {PLAYBACK_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDraft(preset.settings)}
                      aria-pressed={selectedPresetId === preset.id}
                      className={`rounded-lg p-3 text-left transition-colors ${
                        selectedPresetId === preset.id
                          ? "bg-primary text-primary-foreground"
                          : "bg-foreground/10 hover:bg-foreground/20"
                      }`}
                    >
                      <span className="flex flex-wrap items-center gap-x-1.5 text-[17px] font-bold">
                        {preset.name}
                        {preset.id === "default" && (
                          <span className="text-[14px] font-semibold opacity-75">Recommended</span>
                        )}
                      </span>
                      <span className="mt-1 block text-[15px] leading-snug opacity-80">{preset.description}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-3">
                  {([
                    ["gapSeconds", "Silent gap"],
                    ["fadeOutSeconds", "Fade out"],
                    ["fadeInSeconds", "Fade in"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="block text-[17px] font-semibold">
                      {label}
                      <div className="mt-1.5 flex items-center rounded-lg border border-input bg-secondary px-2.5 focus-within:border-primary">
                        <input
                          type="number"
                          min="0"
                          max="10"
                          step="0.1"
                          value={Number.isNaN(draft[key]) ? "" : draft[key]}
                          onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.valueAsNumber }))}
                          className="h-11 min-w-0 flex-1 bg-transparent text-[17px] text-foreground outline-none"
                        />
                        <span className="text-[14px] text-muted-foreground">sec</span>
                      </div>
                    </label>
                  ))}
                </div>
                {hasAudienceCut && <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg bg-foreground/8 p-3">
                  <input type="checkbox" checked={draft.cutAudience} onChange={(event) => setDraft((current) => ({ ...current, cutAudience: event.target.checked }))} className="mt-1 size-5 shrink-0 accent-primary" />
                  <span>
                    <span className="block text-[17px] font-semibold">Cut audience between songs</span>
                    <span className="mt-0.5 block text-[15px] leading-relaxed text-muted-foreground">Use mapped song boundaries to skip applause and spoken interludes. It applies wherever the performance has song timing.</span>
                  </span>
                </label>}
                <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg bg-foreground/8 p-3">
                  <input type="checkbox" checked={draft.builtInFade} onChange={(event) => setDraft((current) => ({ ...current, builtInFade: event.target.checked }))} className="mt-1 size-5 shrink-0 accent-primary" />
                  <span>
                    <span className="block text-[17px] font-semibold">Use built-in overlap fades</span>
                    <span className="mt-0.5 block text-[15px] leading-relaxed text-muted-foreground">Where applause overlaps the music, fade at that spot. Other songs then end without a fade.</span>
                  </span>
                </label>
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" onClick={close} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20">Cancel</button>
                  <button type="button" onClick={apply} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]">Apply</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
