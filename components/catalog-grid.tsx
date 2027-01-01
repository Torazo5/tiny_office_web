"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { saveBrowseCatalogCount } from "@/app/browse-actions";
import { PerformanceCard } from "@/components/performance-card";
import { trackEvent } from "@/components/analytics";
import { CATALOG_BATCH_SIZE, CATALOG_COUNT_COOKIE, mergeCatalogCards, type CatalogPage } from "@/lib/browse-catalog";
import type { CatalogCard, PlaylistSummary } from "@/lib/types";

/** How many cards get an eager image: enough for the first screen on a laptop. */
const PRIORITY_CARD_COUNT = 4;

export type CatalogViewer = { isSignedIn: boolean; videoPlaylists: PlaylistSummary[] };

/**
 * Cards loaded beyond the server's first batch, kept for this tab so Back
 * shows them in the very first render and the scroll position still fits.
 * A refresh clears this; the cookie then tells the server how many to render.
 */
let loadedPage: CatalogPage | null = null;

function rememberCount(count: number) {
  document.cookie = `${CATALOG_COUNT_COOKIE}=${count}; path=/; samesite=lax`;
}

async function fetchPage(offset: number): Promise<CatalogPage> {
  const response = await fetch(`/api/catalog?offset=${offset}`);
  if (!response.ok) throw new Error("Catalog request failed");
  return response.json() as Promise<CatalogPage>;
}

/** Signed-in details arrive after the cards, which never wait for them. */
export function useCatalogViewer(viewerPromise: Promise<CatalogViewer>, hasSession: boolean) {
  const [viewer, setViewer] = useState<CatalogViewer | null>(null);
  useEffect(() => {
    let isCurrent = true;
    viewerPromise.then(
      (value) => { if (isCurrent) setViewer(value); },
      () => { if (isCurrent) setViewer({ isSignedIn: hasSession, videoPlaylists: [] }); },
    );
    return () => { isCurrent = false; };
  }, [hasSession, viewerPromise]);
  return { isSignedIn: viewer?.isSignedIn ?? hasSession, playlists: viewer?.videoPlaylists ?? null };
}

function CatalogSkeletons() {
  return Array.from({ length: 4 }, (_, index) => (
    <div key={index} className="animate-pulse" aria-hidden>
      <div className="aspect-video rounded-[10px] bg-secondary" />
      <div className="mt-3 h-4 w-3/5 rounded bg-secondary" />
      <div className="mt-2 h-3 w-2/5 rounded bg-secondary" />
      <div className="mt-3 h-8 w-28 rounded bg-secondary" />
    </div>
  ));
}

export function PerformanceGrid({
  performances,
  viewerPromise,
  hasSession,
  isBusy = false,
  children,
}: {
  performances: CatalogCard[];
  viewerPromise: Promise<CatalogViewer>;
  hasSession: boolean;
  isBusy?: boolean;
  children?: React.ReactNode;
}) {
  const { isSignedIn, playlists } = useCatalogViewer(viewerPromise, hasSession);
  return (
    <div
      className="grid gap-[22px]"
      style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}
      aria-busy={isBusy}
    >
      {performances.map((performance, index) => (
        <PerformanceCard
          key={performance.videoId}
          performance={performance}
          playlists={playlists}
          isSignedIn={isSignedIn}
          isPriority={index < PRIORITY_CARD_COUNT}
        />
      ))}
      {children}
    </div>
  );
}

export function CatalogGrid({
  initialPage,
  viewerPromise,
  hasSession,
}: {
  initialPage: CatalogPage;
  viewerPromise: Promise<CatalogViewer>;
  hasSession: boolean;
}) {
  // Null on the server and right after a refresh, so hydration always matches.
  const [loaded, setLoaded] = useState(() => loadedPage);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextPageRef = useRef<{ offset: number; page: Promise<CatalogPage> } | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const isLoadedLonger = loaded !== null && loaded.nextOffset > initialPage.nextOffset;
  const { nextOffset, hasMore } = isLoadedLonger ? loaded : initialPage;
  // The server's cards come first: they carry the newest ratings.
  const performances = useMemo(
    () => isLoadedLonger ? mergeCatalogCards(initialPage.performances, loaded.performances) : initialPage.performances,
    [initialPage, isLoadedLonger, loaded],
  );

  function requestPage(offset: number) {
    if (nextPageRef.current?.offset !== offset) {
      const page = fetchPage(offset);
      nextPageRef.current = { offset, page };
      // A failed request must not be reused when the visitor tries again.
      page.catch(() => { if (nextPageRef.current?.page === page) nextPageRef.current = null; });
    }
    return nextPageRef.current!.page;
  }

  // Fetch the next batch as its button comes near, so pressing it feels instant.
  useEffect(() => {
    const target = moreRef.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      requestPage(nextOffset).catch(() => undefined);
    }, { rootMargin: "800px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, nextOffset]);

  // Keep a saved account count as this visit's count, and extend the session cookie's view of it.
  useEffect(() => {
    if (nextOffset > CATALOG_BATCH_SIZE) rememberCount(nextOffset);
  }, [nextOffset]);

  async function loadMore() {
    setIsLoading(true);
    setError(null);
    try {
      const page = await requestPage(nextOffset);
      loadedPage = { ...page, performances: mergeCatalogCards(performances, page.performances) };
      setLoaded(loadedPage);
      if (hasSession) void saveBrowseCatalogCount(page.nextOffset).catch(() => undefined);
      trackEvent({ eventName: "catalog_load_more", source: "catalog_grid", loadMorePage: Math.floor(nextOffset / CATALOG_BATCH_SIZE) + 1 });
    } catch {
      setError("Couldn’t load more performances. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      <PerformanceGrid performances={performances} viewerPromise={viewerPromise} hasSession={hasSession} isBusy={isLoading}>
        {isLoading && <CatalogSkeletons />}
      </PerformanceGrid>
      {(hasMore || error) && (
        <div ref={moreRef} className="mt-8 flex flex-col items-center gap-3">
          {error && <p className="text-[13px] text-primary" role="status">{error}</p>}
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={isLoading}
            className="rounded-lg border border-input px-4 py-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:border-primary hover:text-foreground disabled:cursor-wait disabled:opacity-60"
          >
            {isLoading ? "Loading performances…" : error ? "Try loading again" : "Load more performances"}
          </button>
        </div>
      )}
    </>
  );
}
