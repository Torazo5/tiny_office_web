import Link from "next/link";
import { cookies } from "next/headers";
import { AnalyticsOnMount } from "@/components/analytics";
import { CrateHome } from "@/components/crate/crate-home";
import { HeaderNav, HeaderNotices, Logo } from "@/components/header";
import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { CRATE_PLACE_COOKIE, parseCratePlace } from "@/lib/crate";
import { getCrate } from "@/lib/crate-data";
import { BEHIND, IN_FRONT } from "@/lib/crate-motion";
import { buildSearchIndex, searchCrate } from "@/lib/crate-search";
import { DEFAULT_PLAYBACK_SETTINGS } from "@/lib/playback-settings";
import { getPlaybackDefaults } from "@/lib/profile-data";

/** Records sent with the page; the rest follows from /api/crate right after. */
const RECORDS_BEFORE = IN_FRONT + 5;
const RECORDS_AFTER = BEHIND + 10;
const MAX_FIRST_RESULTS = 24;

async function getSettings() {
  const user = await getCurrentUser();
  return user ? getPlaybackDefaults(user.id) : DEFAULT_PLAYBACK_SETTINGS;
}

export default async function CratePage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const [{ q }, cookieStore, hasSession, crate] = await Promise.all([searchParams, cookies(), hasSessionCookie(), getCrate()]);
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const place = parseCratePlace(cookieStore.get(CRATE_PLACE_COOKIE)?.value);
  const settingsPromise = hasSession ? getSettings() : Promise.resolve(DEFAULT_PLAYBACK_SETTINGS);
  // Handled in the browser; this only stops Node reporting it as unhandled first.
  settingsPromise.catch(() => undefined);

  const results = query ? searchCrate(buildSearchIndex(crate), query).map(({ index }) => index) : null;
  const saved = place ? crate.indexOf(place.videoId) : -1;
  const index = results?.[0] ?? (saved >= 0 ? saved : crate.settle(0));
  const slice = crate.slice(index - RECORDS_BEFORE, index + RECORDS_AFTER);
  if (results) {
    const sent = new Set(slice.rows.map(([position]) => position));
    for (const position of results.slice(0, MAX_FIRST_RESULTS)) {
      if (!sent.has(position)) slice.rows.push(...crate.slice(position, position).rows);
    }
  }

  return (
    <>
      <HeaderNotices />
      <AnalyticsOnMount event={query
        ? { eventName: "search_submitted", source: "search_results", queryLength: query.length, resultCount: results?.length ?? 0 }
        : { eventName: "landing_viewed", source: "catalog" }} />
      <main>
        <CrateHome
          slice={slice}
          initialIndex={index}
          initialSpread={place?.isSpread ?? false}
          initialQuery={query}
          initialResults={results?.slice(0, MAX_FIRST_RESULTS) ?? null}
          hasSession={hasSession}
          settingsPromise={settingsPromise}
          logo={<Logo isShort />}
          nav={<HeaderNav isOverlay />}
        />
      </main>
      <noscript>
        <ul>
          {slice.rows.map(([, [videoId, artist]]) => <li key={videoId}><Link href={`/video/${videoId}`}>{artist}</Link></li>)}
        </ul>
      </noscript>
    </>
  );
}
