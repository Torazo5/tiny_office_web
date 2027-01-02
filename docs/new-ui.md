# The record crate: how it is built, and how it measured (2027-01-02)

The home page is one crate with every concert in it. Looking through it never
touches what is playing. The other pages work as before, in the same style.

## How it is built

| Part | Where |
| --- | --- |
| Crate order, genres, packing for the network | `lib/crate.ts`, `lib/crate-data.ts`, `app/api/crate` |
| Genres and where the faces are, by YouTube video id | `data/genres.json` |
| Movement: springs, poses, one record at a time | `lib/crate-motion.ts` |
| Search that forgives typing mistakes | `lib/crate-search.ts` |
| The page, the crate, the grid, the songs | `components/crate/` |
| A record travelling to the player or a concert page | `lib/record-flight.ts` |
| Random pick, in the same style | `components/random-pick.tsx` |
| The player | `lib/site-playback.ts`, see `docs/keep-playing.md` |

- **The server sends the crate already drawn.** The page has the records around
  the front one; the rest arrives right after. That keeps the first page the same
  size with 300 or 1,500 concerts.
- **14 elements are reused for all records.** Flipping changes transforms and
  opacity directly and never renders React. Nothing runs while the crate is still.
- **Every movement can be turned around halfway**, because it starts from where
  things are, at the speed they have.
- **Only pictures that are about to be seen are fetched**, and they are decoded
  first. Until then a record shows its sleeve color. When the crate is spread
  out, it only keeps its front picture ready.
- **Reduced motion** places things at once, without travelling.
- **The video moves into the bar** while a dialog or the tips are open
  over a concert page, so nothing covers it.

### A new concert

It appears under "New arrivals" until it has a line in `data/genres.json`.
`"unsure": true` marks a genre worth a second look (none now). `focus` is where the
faces are from left (0) to right (100); leave it out for the middle.

### Decision: the crate stays the phone default while playing

At 390x664 the bar leaves little height. The crate then shows fewer names and a
smaller record, but flipping still works well, and the page does not change
shape because you pressed play. Spread out is one press away.

## Measured

Production builds on the same Mac (load average 3-8), old and new
alternating, medians of 5 runs, signed out. The phone profile uses a slowed
network and a 2x slower CPU. Milliseconds.

| Main content visible (LCP) | Before | After |
| --- | --- | --- |
| Home, phone / desktop | 392 / 120 | 372 / 48 |
| Search, phone / desktop | 432 / 112 | 556 / 44 |
| Concert page, phone / desktop | 400 / not reported | 296 / 28 |

| Other | Before | After |
| --- | --- | --- |
| Layout shift (CLS) | 0 to 0.085 | 0 |
| First paint, home phone / desktop | 300 / 52 | 248 / 44 |
| JavaScript on home, phone / desktop | 176 / 176 KB | 184 / 221 KB |
| Pictures on home | 229-236 KB | 286 KB |

Search on a phone is slower because more results fit on the screen. The
before layout shift was the first-visit tip on a concert page.

| Movement | Desktop | Phone size, CPU 4x slower |
| --- | --- | --- |
| Flip, wheel, genre, spread, stack, scroll | 60 fps, worst frame 27 ms | 60 fps, worst frame 31 ms |
| Flip while a concert plays | 60 fps | 60 fps |
| Press to first change | 24-48 ms | 24-80 ms |
| Starting a concert | one 80-150 ms frame | one 35-92 ms frame |

- Starting a concert loads YouTube's player, which causes that one long frame.
- One genre jump on desktop had a single 209 ms frame. It did not return in the
  next three runs, nor did an odd 127 ms one when spreading 1,500 concerts.
- Flipping through all 299 concerts: 14 pictures and about 300 elements
  throughout; memory went from 3.7 to 6.7 MB once the whole catalog had arrived,
  then stayed there.
- With a pretend catalog of about 1,500 concerts: home LCP 368 / 44 ms, the same
  frame rates, and a 39 KB catalog download (26 KB now).

## Checked with real YouTube playback

At 1440x900, 390x844 and 844x390 a concert kept playing through 16 moves around
the site, and on its own page also at 390x664: the same player, no reloads, a
continuous clock. Twenty times a second a script checked that the video was at
least 200x200, visible and uncovered. It always was.

## Known limits

- Google sign-in returns to the live site, so it could not be tried here.
- Signed-in pages were checked with a pretend account and pretend data, never by
  writing to the live database.
- Phones were simulated in Chromium. Not tried: a real phone, Safari, Firefox,
  or a real screen reader (only names, roles and focus were checked).
- A genre with only one concert is covered by a test, not by a real example.
