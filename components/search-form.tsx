"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { trackEvent } from "@/components/analytics";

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
      className="relative order-2 min-w-0 basis-full lg:order-none lg:flex-1 lg:basis-auto lg:max-w-[420px]"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("q");
        const query = typeof value === "string" ? value.trim() : "";
        trackEvent({ eventName: "search_submitted", source: "header_search", queryLength: query.length });
        startSearch(() => router.push(query ? `/?q=${encodeURIComponent(query)}` : "/"));
      }}
    >
      <Input
        // Back and Forward change the query without a page load; show the one in use.
        key={searchQuery}
        type="search"
        name="q"
        defaultValue={searchQuery}
        placeholder="Search performances, artists, songs"
        className="bg-secondary"
        aria-label="Search performances, artists, and songs"
      />
      {isSearching && (
        <LoaderCircle aria-hidden className="pointer-events-none absolute right-8 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary" />
      )}
    </form>
  );
}
