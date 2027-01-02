"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { X } from "lucide-react";
import { submitFeedback } from "@/app/feedback/actions";
import { useCoveredPage } from "@/lib/site-playback";
import { useDraft } from "@/lib/use-draft";

export const OPEN_FEEDBACK_EVENT = "tiny-office:open-feedback";

/** Opened from the menu, on any page. */
export function FeedbackDialog() {
  const pathname = usePathname() ?? "/";
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTransitionPending, startTransition] = useTransition();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [draft, setDraft] = useDraft("feedback");
  const message = draft ?? "";
  const [notice, setNotice] = useState<string | null>(null);

  useCoveredPage(isOpen);

  useEffect(() => {
    const open = () => {
      setNotice(null);
      setIsSubmitted(false);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, open);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, open);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    messageRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [isOpen]);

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
      {isOpen && (
        <div
          className="fixed top-0 right-(--player-bar-width) bottom-(--player-bar-height) left-0 z-70 flex items-center justify-center bg-black/70 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeFeedback();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-dialog-title"
            className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="feedback-dialog-title" className="text-[25px] leading-tight font-extrabold">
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
                <p className="text-[17px] font-medium text-foreground">Thanks. Your feedback is saved.</p>
                <p className="mt-1 text-[16px] leading-relaxed text-muted-foreground">
                  I&apos;ll check it from the admin dashboard every few days.
                </p>
                <button
                  type="button"
                  onClick={closeFeedback}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] mt-4"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
                <p className="text-[16px] leading-relaxed text-muted-foreground">
                  Tell me what happened, what felt confusing, or what you&apos;d love to see next. No sign-in required.
                </p>
                <label htmlFor="feedback-message" className="sr-only">Your feedback</label>
                <textarea
                  ref={messageRef}
                  id="feedback-message"
                  name="message"
                  value={message}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={5000}
                  rows={7}
                  required
                  placeholder="What should I know?"
                  className="w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-[17px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-3 focus:ring-ring/30"
                />
                <input type="hidden" name="source_path" value={pathname} />
                <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden="true">
                  <label htmlFor="feedback-website">Website</label>
                  <input id="feedback-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] text-muted-foreground">{message.length}/5000</span>
                  <button
                    type="submit"
                    disabled={isSaving || isTransitionPending || !message.trim()}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSaving ? "Sending…" : "Send feedback"}
                  </button>
                </div>
                {notice && <p className="text-[15px] text-destructive" role="alert">{notice}</p>}
              </form>
            )}
          </section>
        </div>
      )}
    </>
  );
}
