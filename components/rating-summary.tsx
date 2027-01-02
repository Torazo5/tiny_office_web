import { StarRating } from "@/components/star-rating";
import type { RatingDistributionEntry } from "@/lib/types";

export function RatingSummary({
  average,
  ratingCount,
  reviewCount,
  distribution,
}: {
  average: number | null;
  ratingCount: number;
  reviewCount: number;
  distribution: RatingDistributionEntry[];
}) {
  const peak = Math.max(1, ...distribution.map((entry) => entry.count));
  const bars = [...distribution].reverse();

  return (
    <section aria-labelledby="ratings-heading">
      <h2 id="ratings-heading" className="text-[25px] leading-tight font-extrabold">Ratings</h2>
      {average === null ? <p className="mt-3 text-[18px] text-muted-foreground">Nobody has rated this concert yet.</p> : <><div className="mt-3 flex items-end gap-5">
        <div className="shrink-0">
          <div className="font-mono text-[52px] leading-none font-extrabold tracking-[-0.045em]">
            {average.toFixed(1)}
          </div>
          <StarRating rating={average} size="mt-2 text-[19px]" />
        </div>
        <div className="flex h-18 min-w-0 flex-1 items-end gap-1" role="img" aria-label={`Ratings from half a star to five stars: ${bars.map(({ rating, count }) => `${rating.toFixed(1)}, ${count}`).join("; ")}`}>
          {bars.map((entry) => (
            <div
              key={entry.rating}
              className={`min-w-0 flex-1 rounded-t-sm ${entry.count === 0 ? "bg-foreground/20" : "bg-primary"}`}
              style={{ height: entry.count === 0 ? "3px" : `${Math.max(8, (entry.count / peak) * 100)}%` }}
              title={`${entry.rating.toFixed(1)} stars: ${entry.count}`}
            />
          ))}
        </div>
      </div>
      <p className="mt-3 text-[16px] text-muted-foreground">
        {ratingCount.toLocaleString("en")} {ratingCount === 1 ? "rating" : "ratings"} · {reviewCount.toLocaleString("en")} {reviewCount === 1 ? "review" : "reviews"}
      </p></>}
    </section>
  );
}
