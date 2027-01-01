import Link from "next/link";
import { cookies } from "next/headers";
import { Header } from "@/components/header";
import { CatalogGrid, PerformanceGrid, type CatalogViewer } from "@/components/catalog-grid";
import { AnalyticsOnMount } from "@/components/analytics";
import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { CATALOG_BATCH_SIZE, CATALOG_COUNT_COOKIE, parseCatalogCountCookie, toCatalogCard } from "@/lib/browse-catalog";
import { getSavedCatalogCount } from "@/lib/browse-catalog-preferences";
import { getBrowsePerformancePage, getPerformances, getPlaylists } from "@/lib/data";
import { fuzzySearch } from "@/lib/fuzzy-search";

/** Everything personal on this page. It streams in after the public cards. */
async function getViewer(): Promise<CatalogViewer> {
  const user = await getCurrentUser();
  if (!user) return { isSignedIn: false, videoPlaylists: [] };
  const playlists = await getPlaylists(user.id);
  return { isSignedIn: true, videoPlaylists: playlists.filter((playlist) => playlist.type === "videos") };
}

/** This visit's count, or else the one a signed-in listener saved earlier. */
async function getCatalogCount(hasSession: boolean) {
  const count = parseCatalogCountCookie((await cookies()).get(CATALOG_COUNT_COOKIE)?.value);
  if (count !== null) return count;
  const user = hasSession ? await getCurrentUser() : null;
  return user ? getSavedCatalogCount(user.id) : CATALOG_BATCH_SIZE;
}

async function searchCards(query: string) {
  const matches = fuzzySearch(
    await getPerformances(),
    query,
    (performance) => [
      performance.artist,
      performance.sourceTitle,
      performance.videoId,
      ...performance.songs.map((song) => song.title),
    ].join(" "),
  );
  return matches.map(toCatalogCard);
}

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const hasSession = await hasSessionCookie();
  const viewerPromise = getViewer();
  // Handled by the grid; this only stops Node reporting it as unhandled first.
  viewerPromise.catch(() => undefined);
  const [catalogPage, filteredPerformances] = await Promise.all([
    query ? null : getCatalogCount(hasSession).then((count) => getBrowsePerformancePage(0, count)),
    query ? searchCards(query) : [],
  ]);
  return (
    <>
      <Header showBack={false} searchQuery={query} />
      <main className="p-4 sm:p-8">
        <AnalyticsOnMount event={query
          ? { eventName: "search_submitted", source: "search_results", queryLength: query.length, resultCount: filteredPerformances.length }
          : { eventName: "landing_viewed", source: "catalog" }} />
        <h1 className="text-[22px] font-semibold text-foreground mb-1">
          {query ? `Search results for “${query}”` : "Find your next Tiny Desk set"}
        </h1>
        <p className="text-[13.5px] text-muted-foreground mb-6">
          {query
            ? `${filteredPerformances.length} matching ${filteredPerformances.length === 1 ? "concert" : "concerts"}`
            : "Pick a performance, then start listening to a song right away."}
        </p>

        {!query && (
          <details className="mb-8 max-w-3xl">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-lg border border-border bg-card/50 px-3.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground [&::-webkit-details-marker]:hidden">
              <span>About</span>
              <span aria-hidden className="text-base leading-none text-primary">+</span>
            </summary>
            <div className="mt-3 rounded-xl border border-border bg-card/50 p-4 sm:p-5">
              <h2 className="text-[14px] font-semibold text-foreground">
                About
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                Hi I&apos;m just a coder that is a big fan of Tiny Desk, and wanted a better way to listen to it while building a bigger community. I don&apos;t mean any harm to NPR or Tiny Desk, this is just a way I thought I could enhance some people&apos;s listening experience. If you have any feedback I am happy to receive it at{" "}
                <a className="text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:text-foreground" href="mailto:torazo.tokuda@gmail.com">
                  torazo.tokuda@gmail.com
                </a>
              </p>
            </div>
          </details>
        )}

        {!query && catalogPage ? (
          <CatalogGrid initialPage={catalogPage} viewerPromise={viewerPromise} hasSession={hasSession} />
        ) : filteredPerformances.length > 0 ? (
          <PerformanceGrid performances={filteredPerformances} viewerPromise={viewerPromise} hasSession={hasSession} />
        ) : (
          <>
            <div className="rounded-xl border border-dashed border-border px-6 py-8 text-center">
              <p className="text-[13px] text-muted-foreground">No performances, artists, or songs match that search.</p>
              <p className="mt-2 text-[12.5px] text-muted-foreground/80">If it should be here, send me a request and I&apos;ll look into it.</p>
              <Link
                href={`/song-request?q=${encodeURIComponent(query)}`}
                className="mt-4 inline-flex rounded-lg border border-input px-3.5 py-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
              >
                Open song request page →
              </Link>
            </div>
          </>
        )}
      </main>
    </>
  );
}
