"use client";

import Link from "next/link";
import { useEffect } from "react";
import { trackEvent } from "@/components/analytics";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    trackEvent({ eventName: "error_shown", source: "route_error", errorCategory: "route_error" });
  }, []);
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-4 sm:p-8">
      <section className="w-full max-w-[560px]">
        <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">Tiny Office hit a snag.</h1>
        <p className="mt-4 text-[19px] leading-relaxed text-muted-foreground">
          The page could not finish loading. Try again, or go back to the crate.
        </p>
        <div className="mt-7 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-lg bg-foreground/10 px-4 text-[17px] font-semibold transition-colors hover:bg-foreground/20"
          >
            Back to the crate
          </Link>
        </div>
      </section>
    </main>
  );
}
