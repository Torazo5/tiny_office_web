# Goal: make Tiny Office feel snappy, and stop losing progress on refresh

Torazo: "it's nowhere close to as snappy as I want it", and "every time you
refresh you lose your progress in load more videos etc."

Follow `AGENTS.md`: read the relevant guides in `node_modules/next/dist/docs/`
before writing code, because this Next.js version differs from what you know.

Done means:

1. Refreshing, or going into a concert and back, keeps your place.
2. The main pages are measurably faster, with before and after numbers.
3. Bugs found on the way are fixed or listed, and nothing that worked broke.

Then stop, with everything committed locally.

## 1. Lost progress (do this first)

Reproduce it before fixing it, signed out at least. Known from reading code:

- `components/catalog-grid.tsx` saves the loaded count only when signed in.
  Signed-out visitors always go back to 12.
- For signed-in users the count is saved by `saveBrowseCatalogCount`, and the
  grid ignores any failure. Check whether saving and restoring really work,
  including whether errors are being hidden.
- `app/page.tsx` restores at most 60 on the server. The rest loads 12 at a
  time, one request after another, so the page is short at first and the
  scroll position is probably lost.

Target: after Load more, a refresh or Back shows the same concerts at the same
scroll position, signed in or out, without a visible jump or hydration error.
"Etc." means other places too: check search, filters, playlists, Random Pick,
Adventure, unsaved form text, and the current song and position on a concert
page. Fix what a listener would reasonably expect to survive a refresh; list
the rest. Don't make audio start by itself after a refresh.

## 2. Speed

Measure first, on a production build (`next build` and `next start`), at phone
and desktop sizes: home, search, a concert page, playlists, and Load more.
Record server response time, LCP, CLS, interaction delay, JavaScript sent and
the number of database requests. Use several runs and the median. Another
agent is running audio work on this Mac, so compare before and after close
together and note the load.

Leads from reading the code, to be confirmed by measurement:

- `getBrowsePerformancePage` in `lib/data.ts` is not cached. Every home load
  and every Load more queries the database, and also reads the identity of
  every concert just to build links.
- The home page waits for the user, then the saved count, then the catalogue,
  before it shows anything. `getPlaylists()` loads even when signed out.
- Search loads the whole catalogue on the server for each query.
- `components/youtube-thumbnail.tsx` uses `unoptimized` images, and every card
  is a client component. 41 files use `"use client"`.
- `vercel.json` runs functions in Singapore (`sin1`). Check where the database
  is before suggesting a change; don't change the region yourself.

Aim for things people feel: content or a skeleton straight away, instant
response to taps, fast Load more and Back, no layout jumps, smooth scrolling
with 300 cards. Start with the biggest measured win. Drop changes that don't
help. Keep the current look. Avoid new dependencies unless clearly worth it.

Cache only public data across users. Playlists, hearts, ratings by a user,
drafts and admin data must never leak from one person to another. After a
rating, heart or approved edit, the public pages must still update.
Image optimization can cost money on Vercel: prefer smaller YouTube thumbnail
sizes, and say so if you turn optimization on.

## 3. Bugs

- The catalogue sort (`verified`, `confidence_avg`, `artist`) has no unique
  tie-breaker, so Load more could skip or repeat concerts. Confirm and fix.
- Check the console for errors and the main flows for breakage: play, seek,
  next song, autoplay to the next concert, search, Back and Forward, phone
  layout.
- Autoplay and the shared YouTube player were fixed on 2027-01-01
  (PR #1, `components/video-embed.tsx`, `lib/youtube-iframe-api.ts`). Don't
  undo that; retest autoplay if you touch those files.

Fix clear bugs. List anything that is really a product decision.

## Limits

- `.env.local` points at the live database and holds only the three public
  settings. Treat the database as read-only: no writes, migrations or seeding.
  If an index or schema change would help, write it up with the expected gain
  and don't apply it.
- The app records usage events (`components/analytics.tsx`,
  `app/api/analytics`). Block those requests while testing, so test visits
  don't end up in the real stats. Don't load-test the live site or database.
- Signed-in and admin flows can't be fully tested without an account. Don't
  ask for a password or create an account; say what wasn't tested.
- Don't push, open a PR or deploy.
- Only about 12 GB of disk is free and another job needs at least 10 GB kept
  free. Check before installing, keep installs small, and clean up your own
  build output. Use a free port and stop only servers you started.
- Small focused commits. Before each code commit run `npm run build`, and run
  `npm test` and `npm run lint` as well. Add tests for the restore logic and
  the paging order. Log major errors in `docs/engineering-log.md`.

## Report

Write `docs/web-speed.md`: before and after table, what changed and why, bugs
fixed, what is left, and what wasn't tested. Finish by telling Torazo, in plain
words, what now feels faster, how to try it locally, and any decision needed.
