"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { trackEvent } from "@/components/analytics";

export const searchFieldClass = "h-10 w-full min-w-0 rounded-lg bg-foreground/11 px-3 text-[16px] font-medium placeholder:text-foreground/78 md:h-11 md:px-4 md:text-[17px]";

export function SearchForm({ searchQuery }: { searchQuery: string }) {
  const router = useRouter();
  const [isSearching, startSearch] = useTransition();

  return (
    <form
      // Still a working GET form before the page's JavaScript has loaded.
      action="/"
      method="get"
      role="search"
      aria-busy={isSearching}
      className="relative min-w-0 flex-1 md:max-w-[340px]"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("q");
        const query = typeof value === "string" ? value.trim() : "";
        trackEvent({ eventName: "search_submitted", source: "header_search", queryLength: query.length });
        startSearch(() => router.push(query ? `/?q=${encodeURIComponent(query)}` : "/"));
      }}
    >
      <input
        // Back and Forward change the query without a page load; show the one in use.
        key={searchQuery}
        type="search"
        name="q"
        defaultValue={searchQuery}
        placeholder="Find an artist or song"
        className={searchFieldClass}
        aria-label="Find an artist or song"
      />
      {isSearching && (
        <LoaderCircle aria-hidden className="pointer-events-none absolute right-8 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary" />
      )}
    </form>
  );
}
