# Web speed and keeping your place: results (2027-01-01)

Brief: `docs/web-speed-goal.md`. Nothing was pushed or deployed, and the live
database was only read.

## Before and after

Medians of 5 runs, signed out, production builds, old and new alternating run
by run on the same Mac (load average 16-43 from other work). The phone profile
uses a slowed network and a 2x slower CPU. Times are in milliseconds.

| Page | Page complete | Main content visible (LCP) | Database requests |
| --- | --- | --- | --- |
| Home, phone | 525 → 79 | 948 → 448 | 4 → 0 |
| Home, desktop | 548 → 33 | 708 → 124 | 4 → 0 |
| Search, phone | 527 → 80 | 868 → 404 | 4 → 0 |
| Search, desktop | 479 → 22 | 652 → 132 | 4 → 0 |
| Concert player, phone | 569 → 88 | 676 → 284 | 9 → 0 |
| Concert player, desktop | 468 → 20 | 548 → 132 | 9 → 0 |
| Random pick, phone | 681 → 131 | 780 → 308 | 4 → 0 |
| Random pick, desktop | 492 → 52 | 576 → 408 | 4 → 0 |
| Playlists (signed out), phone | 77 → 78 | 252 → 260 | 0 → 0 |
| Playlists (signed out), desktop | 11 → 13 | 56 → 64 | 0 → 0 |

| Other | Before | After |
| --- | --- | --- |
| Load more, press to cards shown, phone | 445 | 40 |
| Load more, press to cards shown, desktop | 547 | 35 |
| Database requests per Load more | 4 | 0 |
| Thumbnails on home, normal desktop screen | 483 KB | 229 KB |
| Thumbnails on search, normal desktop screen | 1004 KB | 465 KB |
| JavaScript on home | 178 KB | 174 KB |
| First response (TTFB), phone / desktop home | 63 / 10 | 62 / 14 |
| Layout shift (CLS), all pages | 0 | 0 |
| Interaction delay on Load more | 40 | 40 |
| `npm run build` | 7 min 4 s | 22 s |

How to read this:

- "0 requests" means the shared cache was warm. The first visit after a deploy,
  or after a rating, heart or approved edit, still reads the database.
- This Mac is far from the database in Singapore. On Vercel the server is next
  to it, so expect a smaller gain there than in this table.
- The old first response was quick only because it was an empty skeleton;
  "page complete" is the fair comparison.
- CLS was measured with the first-visit tips dismissed.
- The old build time was measured while the Mac was busier than for the new one.
- With all 299 concerts on a phone, scrolling stays at 60 frames a second
  (it did before too), and a refresh loads all 299 in 38 KB.

## What changed, and why

- **One shared copy of the public catalogue.** Home, Load more, search, concert
  pages and Random pick read it instead of the database. It refreshes every 5
  minutes. Ratings, hearts, reviews, profile names, presets and approved edits
  refresh their part immediately.
- **Private data stays out of it.** Playlists, hearts by a user, drafts and
  admin data are still read per person, and stream in after the public content.
- **Links worked out once.** Concert links used to compare every concert with
  every other one on each page load.
- **Load more is fetched early**, as its button comes near.
- **Smaller thumbnails** straight from YouTube, 320px on normal screens and
  480px on sharp ones. Vercel's paid image optimization is not used.
- **Search no longer reloads the whole page.**
- **Listening updates no longer re-render the concert page** every 15 seconds
  for signed-in listeners. Found by reading the code; gain not measured.

## What now survives a refresh or Back

| Where | Before | Now |
| --- | --- | --- |
| Home after Load more | Back to 12 concerts | Same concerts, same scroll position |
| Search | Refresh jumped to the top | Same scroll position |
| Concert player | Started over | Same song and time, paused; Only songs and Autoplay kept |
| Random pick | Queue lost | Same queue, song and time, paused |
| Playlist player | Started over | Same track and time, loop and shuffle kept |
| Song request, feedback, review text, timeline edits | Lost | Kept in that tab until sent |

Timeline editing has a new "Discard my edits" button, because a refresh used to
be the way to start again.

## Bugs fixed

- Refreshing a concert reached by autoplay, or going Back to it, started the
  sound by itself.
- The catalogue sort had no unique tie-breaker. No two concerts tie today, so
  nobody has hit it yet.
- If reading a listener's saved count failed, the whole home page failed. Save
  errors were hidden; both are now logged on the server.
- Public concert and artist pages never showed approved edits until the next
  deploy.
- A failed song request cleared what had been typed.
- The header menu slid under the search box on narrower laptop windows.

## Left for later

- Concert, artist and login pages always show "Sign in", even when signed in,
  because they are prebuilt for everyone.
- A catalogue card opens a setlist page first, and the player is one more tap.
- The playlist name being typed, the search inside a playlist, and admin
  accept/keep choices are still lost on refresh.
- After a refresh, Random pick briefly shows its setup screen.
- Accounts save at most 300 loaded concerts (a database rule; there are 299
  now). The browser remembers up to 1,000 for the current visit.
- Newly seeded concerts can take up to 5 minutes to appear in lists.
- No index or schema change is needed. The database and `sin1` are both in
  Singapore, so the region is right.

## Not tested

- **Real YouTube sound.** YouTube asked the test browsers to prove they were
  not a bot, and that was not bypassed. Playing, seeking, next song, autoplay
  to the next concert and resuming were tested with a stand-in player.
- **Real accounts.** Signed-in checks used two invented listeners whose data
  stayed in memory. Playlists did not leak between them, and a rating and a
  heart appeared at once for a signed-out visitor.
- Admin approval, playing a real saved playlist, Safari, Firefox and a physical
  phone.
