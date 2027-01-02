"use client";

import { useActionState } from "react";
import Form from "next/form";
import { selectListeningPreset, type ReviewActionState } from "@/app/review/actions";
import type { ListeningPreset, PerformanceCutKey } from "@/lib/types";

export function PresetPicker({
  videoId,
  variantKey,
  presets,
  selectedPresetId,
  isSignedIn,
}: {
  videoId: string;
  variantKey: PerformanceCutKey;
  presets: ListeningPreset[];
  selectedPresetId: string | null;
  isSignedIn: boolean;
}) {
  const [state, action, pending] = useActionState<ReviewActionState, FormData>(selectListeningPreset, null);

  if (presets.length === 0) return null;

  return (
    <div className="rounded-xl bg-card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <div>
          <div className="text-[19px] font-bold">Listening presets</div>
          <p className="text-[15px] text-muted-foreground">
            Try another listener&apos;s timeline without changing main truth.
          </p>
        </div>
        {!isSignedIn && <span className="text-[15px] text-muted-foreground">Preview only</span>}
      </div>

      <Form
        // next/form previews without a page load, which would stop the music.
        action={isSignedIn ? action : `/video/${videoId}`}
        className="flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="performance_video_id" value={videoId} />
        <input type="hidden" name="variant_key" value={variantKey} />
        <select
          name="preset_id"
          defaultValue={selectedPresetId ?? "ground-truth"}
          className="h-11 min-w-[220px] flex-1 rounded-lg border border-input bg-background px-2.5 text-[17px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="ground-truth">Main truth</option>
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name} · {preset.ownerName}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground/10 px-4 text-[16px] font-semibold transition-colors hover:bg-foreground/20 disabled:opacity-60"
        >
          {isSignedIn ? (pending ? "Saving…" : "Use this preset") : "Preview"}
        </button>
      </Form>
      {state?.error && <p className="mt-2 text-[15px] text-destructive">{state.error}</p>}
      {state?.success && <p className="mt-2 text-[15px] text-success">{state.success}</p>}
    </div>
  );
}
