"use client";

import Link from "next/link";
import { useState } from "react";
import { saveRating, saveReview } from "@/app/ratings/actions";
import { StarPicker } from "@/components/star-picker";
import { trackEvent } from "@/components/analytics";
import { useDraft } from "@/lib/use-draft";

export function RatingReviewPanel({
  videoId,
  userId,
  initialRating,
  initialReview,
}: {
  videoId: string;
  userId: string | null;
  initialRating: number | null;
  initialReview: { rating: number; text: string } | null;
}) {
  const [rating, setRating] = useState(initialReview?.rating ?? initialRating);
  const isSignedIn = userId !== null;
  const [savedText, setSavedText] = useState(initialReview?.text ?? "");
  const [draft, setDraft] = useDraft(`review:${userId ?? "signed-out"}:${videoId}`);
  const reviewText = draft ?? savedText;
  // Null until the writer opens or closes the form; unsent text reopens it after a refresh.
  const [isOpen, setIsOpen] = useState<boolean | null>(null);
  const isWriting = isOpen ?? (Boolean(initialReview) || draft !== null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleRating(nextRating: number) {
    if (!isSignedIn) return;
    const previousRating = rating;
    setRating(nextRating);
    setMessage(null);
    setIsSaving(true);
    const result = await saveRating(videoId, nextRating);
    if (result?.error) {
      setRating(previousRating);
      setMessage(result.error);
    } else {
      setMessage(result?.success ?? "Rating saved.");
      trackEvent({ eventName: "rating_saved", source: "rating_panel", performanceVideoId: videoId });
    }
    setIsSaving(false);
  }

  async function handleReviewSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating) {
      setMessage("Choose a star rating before saving your review.");
      return;
    }

    setMessage(null);
    setIsSaving(true);
    const result = await saveReview({
      performanceVideoId: videoId,
      rating,
      text: reviewText,
    });
    setMessage(result?.error ?? result?.success ?? null);
    setIsSaving(false);
    if (!result?.error) {
      setSavedText(reviewText);
      setDraft(null);
      setIsOpen(false);
      trackEvent({ eventName: "review_published", source: "rating_panel", performanceVideoId: videoId });
    }
  }

  return (
    <section className="mb-6 flex flex-col gap-4 rounded-xl border border-border bg-secondary/20 p-5 sm:p-6">
      <div>
        <h2 className="text-[17px] font-semibold text-foreground">Add your rating</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">Your score powers the community rating. Add a review to share the why.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        <span className="text-[13px] font-medium text-muted-foreground">Your rating</span>
        {isSignedIn ? (
          <StarPicker value={rating} onChange={(value) => void handleRating(value)} disabled={isSaving} />
        ) : (
          <Link
            href={{ pathname: "/login", query: { next: `/video/${videoId}` } }}
            className="text-[12.5px] font-medium text-primary hover:underline"
          >
            Sign in to rate
          </Link>
        )}
        <div className="flex-1" />
        {isSignedIn ? (
          <button
            type="button"
            onClick={() => {
              setIsOpen(!isWriting);
              setMessage(null);
            }}
            className="text-[12.5px] font-medium text-primary hover:underline"
          >
            {isWriting ? "Close review" : initialReview ? "Edit review" : "Write a review"}
          </button>
        ) : (
          <Link
            href={{ pathname: "/login", query: { next: `/video/${videoId}` } }}
            className="text-[12.5px] font-medium text-primary hover:underline"
          >
            Write a review
          </Link>
        )}
      </div>

      {isWriting && isSignedIn && (
        <form onSubmit={(event) => void handleReviewSubmit(event)} className="flex flex-col gap-3 border-t border-border pt-4">
          <label htmlFor={`review-${videoId}`} className="sr-only">Your review</label>
          <textarea
            id={`review-${videoId}`}
            value={reviewText}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={5000}
            rows={6}
            placeholder="What did you think of this set?"
            className="w-full resize-y rounded-lg border border-input bg-background px-3.5 py-3 text-[14px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted-foreground">{reviewText.length}/5000</span>
            <button
              type="submit"
              disabled={isSaving || !reviewText.trim() || !rating}
              className="rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? "Saving…" : initialReview ? "Update review" : "Publish review"}
            </button>
          </div>
        </form>
      )}

      {message && <p className="text-[12px] text-muted-foreground">{message}</p>}
    </section>
  );
}
