"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { MessageSquare, X } from "lucide-react";
import { submitFeedback } from "@/app/feedback/actions";
import { useDraft } from "@/lib/use-draft";

export function FeedbackButton() {
  const pathname = usePathname() ?? "/";
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTransitionPending, startTransition] = useTransition();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [draft, setDraft] = useDraft("feedback");
  const message = draft ?? "";
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function openFeedback() {
    setNotice(null);
    setIsSubmitted(false);
    setIsOpen(true);
  }

  function closeFeedback() {
    if (isSaving || isTransitionPending) return;
    setIsOpen(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setNotice(null);
    setIsSaving(true);

    startTransition(() => {
      void submitFeedback(formData)
        .then((result) => {
          if (result?.error) {
            setNotice(result.error);
            return;
          }
          setIsSubmitted(true);
          setDraft(null);
        })
        .catch(() => {
          setNotice("Could not save your feedback. Please try again.");
        })
        .finally(() => setIsSaving(false));
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openFeedback}
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom)+var(--player-bar-height,0px))] right-4 z-40 flex size-12 items-center justify-center rounded-full border border-primary/30 bg-card/95 p-0 text-left shadow-[0_12px_30px_rgba(0,0,0,0.35)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-[0_16px_35px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:bottom-[calc(1.5rem+var(--player-bar-height,0px))] sm:right-6 sm:size-auto sm:w-[min(18rem,calc(100vw-2rem))] sm:items-center sm:justify-start sm:gap-3 sm:rounded-2xl sm:p-3.5"
        aria-label="Open feedback form"
        aria-haspopup="dialog"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
          <MessageSquare aria-hidden className="size-[18px]" />
        </span>
        <span className="hidden min-w-0 flex-1 sm:block">
          <span className="block font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-primary">Your voice matters</span>
          <span className="mt-0.5 block text-[13.5px] font-semibold text-foreground">Facing an issue?</span>
          <span className="mt-0.5 block text-[11.5px] text-muted-foreground">Want to give feedback?</span>
        </span>
        <span aria-hidden className="hidden shrink-0 text-lg leading-none text-primary sm:block">↗</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-x-0 top-0 bottom-[var(--player-bar-height,0px)] z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeFeedback();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-dialog-title"
            className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">TinyOffice feedback</p>
                <h2 id="feedback-dialog-title" className="mt-2 text-[19px] font-semibold text-foreground">
                  Facing an issue or want to give feedback?
                </h2>
              </div>
              <button
                type="button"
                onClick={closeFeedback}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                aria-label="Close feedback dialog"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>

            {isSubmitted ? (
              <div className="mt-6 rounded-xl border border-success/30 bg-success/10 p-4">
                <p className="text-[14px] font-medium text-foreground">Thanks — your feedback is saved.</p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                  I&apos;ll check it from the admin dashboard every few days.
                </p>
                <button
                  type="button"
                  onClick={closeFeedback}
                  className="mt-4 rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  Tell me what happened, what felt confusing, or what you&apos;d love to see next. No sign-in required.
                </p>
                <label htmlFor="feedback-message" className="sr-only">Your feedback</label>
                <textarea
                  id="feedback-message"
                  name="message"
                  value={message}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={5000}
                  rows={7}
                  required
                  placeholder="What should I know?"
                  className="w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-[14px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-ring/30"
                />
                <input type="hidden" name="source_path" value={pathname} />
                <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                  <label htmlFor="feedback-website">Website</label>
                  <input id="feedback-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-muted-foreground">{message.length}/5000</span>
                  <button
                    type="submit"
                    disabled={isSaving || isTransitionPending || !message.trim()}
                    className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSaving ? "Sending…" : "Send feedback"}
                  </button>
                </div>
                {notice && <p className="text-[12px] text-primary" role="alert">{notice}</p>}
              </form>
            )}
          </section>
        </div>
      )}
    </>
  );
}
