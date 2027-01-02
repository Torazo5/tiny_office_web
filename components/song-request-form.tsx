"use client";

import { useActionState } from "react";
import { submitSongRequest, type SongRequestActionState } from "@/app/song-request/actions";
import { useDraft } from "@/lib/use-draft";

export function SongRequestForm({
  initialQuery = "",
  sourcePath = "/song-request",
}: {
  initialQuery?: string;
  sourcePath?: string;
}) {
  const [queryDraft, setQueryDraft] = useDraft(`song-request:${initialQuery}:query`);
  const [noteDraft, setNoteDraft] = useDraft(`song-request:${initialQuery}:note`);
  const [state, action, pending] = useActionState<SongRequestActionState, FormData>(async (previous, formData) => {
    const result = await submitSongRequest(previous, formData);
    if (result?.success) {
      setQueryDraft(null);
      setNoteDraft(null);
    }
    return result;
  }, null);

  if (state?.success) {
    return (
      <div className="rounded-xl border border-success/30 bg-success/10 p-4" role="status">
        <p className="text-[17px] font-semibold text-foreground">Request saved.</p>
        <p className="mt-1 text-[16px] leading-relaxed text-muted-foreground">{state.success}</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <div>
        <label htmlFor="song-request-query" className="text-[15px] font-semibold text-foreground">
          What should we look for?
        </label>
        <input
          id="song-request-query"
          name="query"
          value={queryDraft ?? initialQuery}
          onChange={(event) => setQueryDraft(event.target.value)}
          maxLength={200}
          required
          placeholder="Artist, concert, or video title"
          className="mt-1.5 h-11 w-full rounded-lg border border-input bg-background px-3 text-[16px] text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-primary/20"
        />
      </div>
      <div>
        <label htmlFor="song-request-note" className="text-[15px] font-semibold text-foreground">
          Anything helpful? <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="song-request-note"
          name="note"
          value={noteDraft ?? ""}
          onChange={(event) => setNoteDraft(event.target.value)}
          maxLength={1000}
          rows={4}
          placeholder="A date, a venue, or a link you found elsewhere"
          className="mt-1.5 w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 text-[16px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-primary/20"
        />
      </div>
      <input type="hidden" name="source_path" value={sourcePath} />
      <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="song-request-website">Website</label>
        <input id="song-request-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] leading-relaxed text-muted-foreground">No sign-in required.</p>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? "Saving…" : "Send request"}
        </button>
      </div>
      {state?.error && <p className="text-[15px] text-destructive" role="alert">{state.error}</p>}
    </form>
  );
}
