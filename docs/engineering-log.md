# Engineering log

Use this file for major errors and their outcomes. Do not include secrets,
tokens, personal data, or full environment-variable values.

### 2027-01-02 — Random pick did not start when the browser blocks storage

- **Symptom and impact:** With site storage blocked, Shuffle songs and Shuffle whole concerts did nothing: the start screen stayed.
- **Root cause / evidence:** The visit count was sent before playback started, and reading its identifier from storage threw a `SecurityError` that stopped the rest of the click. Found in review and repeated in a browser with storage reads made to fail.
- **Systems and files:** `components/analytics.tsx`, `components/random-pick.tsx`.
- **Resolution / next action:** Counting can no longer throw into the page, and playback starts first.
- **Verification:** `scripts/analytics.test.mjs`, and Shuffle songs played in a production build with storage reads failing. `npm run build`, `npm test` and `npm run lint` passed.

### 2027-01-02 — Sign-in and admin access were too permissive

- **Symptom and impact:** A login review found several weak spots: loose checks on the return address after sign-in, sign-in messages taken from the address, accounts without a confirmed email, and admin mode protected by a password alone. No misuse is known.
- **Root cause / evidence:** Return addresses were compared as text instead of being read the way a browser reads them. Email sign-up had no confirmation or password reset. The admin check did not look at who was asking.
- **Systems and files:** `lib/safe-next.ts`, `lib/admin-users.ts`, `lib/admin-session.ts`, `app/auth/`, `app/login/page.tsx`, `app/review/actions.ts`, `components/login-form.tsx`.
- **Resolution / next action:** Google is the only way to sign in. Return addresses share one stricter check, and sign-in errors are fixed sentences. The server logs only Supabase's short error names, never the address or sign-in code. Admin mode needs an account listed in `ADMIN_USER_IDS` as well as the password, and ends on sign-out. The owner must set that variable before merging, and turn off the Email provider in Supabase after checking for email-only accounts.
- **Verification:** `scripts/sign-in.test.mjs` covers return addresses and the admin list. Redirects, the error and the signed-out header were checked on a local production build. Real Google sign-in only works on the live address and must be tried after merging.

### 2027-01-02 — YouTube player froze after an autoplay hand-off (seen once)

- **Symptom and impact:** While testing the player bar, the next concert stayed black and silent after autoplay, and pressing play did nothing.
- **Root cause / evidence:** Unresolved. YouTube's iframe stopped sending any messages. That player had been switched between phone and desktop emulation while alive. The same video and steps worked on a bare page, and five later hand-offs in the app worked.
- **Systems and files:** YouTube IFrame player, `lib/concert-playback.ts`.
- **Resolution / next action:** A second press on play replaces a player that has not reacted for 3 seconds. Watch for it on real devices.
- **Verification:** Unit test for the replacement in `scripts/concert-playback.test.mjs`; not reproduced with a real freeze. `npm run build`, `npm test` and `npm run lint` passed.

### 2027-01-01 — Refresh and Back lost the listener's place

- **Symptom and impact:** After Load more, a refresh or Back returned to 12 concerts. Concerts, Random pick queues and typed text were also lost, and refreshing an autoplay link started the sound by itself.
- **Root cause / evidence:** The loaded count was saved only for signed-in users, and the page component forgot the extra cards when it closed. A short loading skeleton also made the browser give up restoring the scroll position on phones. A failed read of the saved count made the whole home page fail.
- **Systems and files:** `app/page.tsx`, `components/catalog-grid.tsx`, `components/video-embed.tsx`, `components/playlist-player.tsx`, `components/adventure-experience.tsx`, `lib/browse-catalog.ts`, `lib/page-memory.ts`, `lib/use-draft.ts`.
- **Resolution / next action:** A session cookie tells the server how many cards to render, and players and drafts are remembered per tab. Home has no loading skeleton; do not add one back. Check real YouTube playback by hand, because YouTube blocks automated browsers.
- **Verification:** Same cards and scroll position after refresh and Back at phone and desktop sizes, with no layout shift or console errors. Player flows passed with a stand-in YouTube API. `npm run build`, `npm test` (50/50) and `npm run lint` passed. Details in `docs/web-speed.md`.

### 2027-01-01 — Video was black after autoplay moved to the next concert

- **Symptom and impact:** After an autoplay hand-off the next concert was audible but the video area was black, both on returning to the tab and while watching.
- **Root cause / evidence:** The persistent player frame in `<body>` had `z-index: 0`. The next page is added to `<body>` after it, so the page's black video box painted over the player. Earlier checks read the player state but not what was on screen.
- **Systems and files:** `lib/youtube-iframe-api.ts`.
- **Resolution / next action:** Raised the frame to `z-index: 1`, still below menus (20) and dialogs (50). Re-check on the Vercel preview.
- **Verification:** Reproduced in Chrome with real YouTube playback on a stub page, then confirmed by screenshots and hit-testing: returning to the tab, a second autoplay while visible, browser back, picking a song during the countdown, and the playback settings dialog over the player. `npm test` (33/33) and ESLint passed. `npm run build` compiled and type-checked, then stopped because no Supabase database is configured locally.

### 2027-01-01 — Autoplay started the next concert late and silently

- **Symptom and impact:** After a concert ended, the next one could play at volume 0, and in a background tab it could start 20-30s late instead of 5s.
- **Root cause / evidence:** YouTube's `getVolume()` reads 0 just after `loadVideoById`, and the next page saved that as the viewer's volume. Playback also waited for the next page to load, and a silent background tab on a busy machine gets little time to run. Separately, YouTube can send a stray ENDED event when a viewer scrubs back right after the end.
- **Systems and files:** `components/video-embed.tsx`, `lib/youtube-iframe-api.ts`, `app/video/[id]/page.tsx`.
- **Resolution / next action:** The player loads the next concert as soon as the countdown ends, and the page adopts it with the volume carried over. Replaying, scrubbing, or picking a song cancels the countdown. Re-check on the Vercel preview with real data.
- **Verification:** Real YouTube playback in Chrome, using the real player component on a stub page: hidden tab, Only songs, slow next page, replay, scrub, Cancel, and leaving mid-switch all passed. `npm test` (33/33), ESLint and `tsc` passed. `npm run build` compiled and type-checked, then stopped at page-data collection because no Supabase database is configured locally.

### 2026-11-27 — Background-tab autoplay build verification blocked by missing Supabase env

- **Symptom and impact:** The production build for the 5-second autoplay countdown and hidden-tab autoplay could not finish, and the background-tab flow has not been browser-verified.
- **Root cause / evidence:** This worktree has no local env file. `npm run build` compiled and finished TypeScript, then failed during page-data collection because `NEXT_PUBLIC_SITE_URL` and the public Supabase variables are unset.
- **Systems and files:** Local environment configuration, `components/video-embed.tsx`, `lib/youtube-iframe-api.ts`.
- **Resolution / next action:** Verified on the Vercel preview instead. The first version reloaded the player when the viewer returned to the tab; it now keeps one YouTube iframe alive across concert pages. Re-check on the preview: a concert ending in a background tab should continue ~5s later with no reload when you return.
- **Verification:** `npm test` passed all 33 tests; ESLint passed on the changed files; Next compiled and type-checked successfully.

### 2026-09-22 — Autoplay production-build verification blocked by Turbopack worker permissions

- **Symptom and impact:** The production build could not complete while verifying preloaded autoplay and weighted listener preferences, so browser-level transition verification remains pending.
- **Root cause / evidence:** After a sandboxed build stopped at the existing Google Fonts fetch, an elevated retry fetched past that point but Turbopack failed while processing `app/globals.css`: its CSS worker could not create a process that binds a port (`Operation not permitted`).
- **Systems and files:** Next.js 16.3/Turbopack, local worker permissions, `components/video-embed.tsx`, `lib/autoplay.ts`, `lib/engagement-data.ts`, and `app/video/[id]/page.tsx`.
- **Resolution / next action:** No application workaround was added for this environment-only build failure. Run the build and confirm an end-of-concert transition in a runtime that permits Turbopack workers.
- **Verification:** `npm test` passed all 33 tests, `npx tsc --noEmit` passed, and `git diff --check` passed. `npm run lint` remains blocked by the unrelated existing `components/catalog-grid.tsx:73` React-hooks error.

### 2026-09-22 — Autoplay commit blocked by Git metadata permissions

- **Symptom and impact:** The verified autoplay change could not be staged or committed locally.
- **Root cause / evidence:** The scoped `git add` failed while creating `.git/index.lock` with `Operation not permitted`; project files remain writable but Git metadata is not.
- **Systems and files:** The repository Git index and the autoplay files listed by `git status`.
- **Resolution / next action:** Run the scoped stage and commit from an environment with writable Git metadata. Do not publish or push this change.
- **Verification:** `git diff --check` passed before staging; the failed add created no index lock.

### 2026-08-30 — Autoplay production-build verification blocked by local public Supabase configuration

- **Symptom and impact:** The required production build validation for continuous video autoplay and its visible controls cannot finish in this local shell, so the browser playback flow has not received end-to-end verification here.
- **Root cause / evidence:** The standard Turbopack build is blocked by sandbox worker-port permissions while processing the existing `app/globals.css`. A Webpack build with `NEXT_PUBLIC_SITE_URL` compiled the application and completed TypeScript, then failed during page-data collection because `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not set locally.
- **Systems and files:** Next.js/Turbopack and Webpack build tooling, local environment configuration, Supabase public client, `app/globals.css`, `components/video-embed.tsx`, and `components/player-context.tsx`.
- **Resolution / next action:** Supply the public Supabase variables and site URL through local `.env.local` or Vercel environment settings, then run a production build in an environment that permits Turbopack workers. Manually verify that autoplay advances a full concert and the last song in Only songs mode.
- **Verification:** `npm test` passed all 32 tests, `npm run lint` and `npx tsc --noEmit` passed, and `git diff --check` passed. `npx next build --webpack` compiled successfully and finished TypeScript before the expected missing-Supabase-configuration failure.

### 2026-08-13 — Button-affordance production-build verification blocked

- **Symptom and impact:** The required production build could not complete while verifying the clearer Random Pick source and mode buttons.
- **Root cause / evidence:** Next.js 16.3 Turbopack stopped before application compilation while processing the existing `app/globals.css`; both the sandboxed run and a narrow elevated retry failed while creating a worker process and binding an internal port (`Operation not permitted`).
- **Systems and files:** Next.js/Turbopack, local process/port permissions, `components/adventure-experience.tsx`, and `app/globals.css`.
- **Resolution / next action:** Re-run `npm run build` in a runtime that permits Next.js worker processes and port operations. No application workaround was added for this environment-only failure.
- **Verification:** `npm run lint`, `npx tsc --noEmit`, `npm test`, and `git diff --check` passed; both production-build attempts failed before compiling the changed application module.

### 2026-08-13 — Header navigation button build verification blocked

- **Symptom and impact:** The required production build could not complete while verifying the clearer header navigation buttons for Playlists, Song request, and Liked songs.
- **Root cause / evidence:** Next.js 16.3 Turbopack stopped before application compilation while processing the existing `app/globals.css`; both the sandboxed run and a narrow elevated retry failed while creating a worker process and binding an internal port (`Operation not permitted`).
- **Systems and files:** Next.js/Turbopack, local process/port permissions, `components/header.tsx`, and `app/globals.css`.
- **Resolution / next action:** Re-run `npm run build` in a runtime that permits Next.js worker processes and port operations. No application workaround was added for this environment-only failure.
- **Verification:** `npm run lint`, `npx tsc --noEmit`, `npm test`, and `git diff --check` passed; both production-build attempts failed before compiling the changed application module.

### 2026-08-09 — Catalog performance refactor build verification blocked by WSL1

- **Symptom and impact:** The required `npm run build` check could not start,
  so the catalog data-path refactor has not received production-build
  verification in this shell.
- **Root cause / evidence:** The repository's `npm` launcher resolves to a
  Windows Node.js installation and exits before Next.js starts with `WSL 1 is
  not supported` and `Could not determine Node.js install directory`.
- **Systems and files:** WSL1/Windows Node.js interop, `npm run build`,
  `lib/data.ts`, `lib/auth.ts`, `lib/profile-data.ts`, the affected App Router
  pages, and `vercel.json`.
- **Resolution / next action:** Run `npm run build`, `npm run lint`, and
  `npx tsc --noEmit` from WSL2 or another Linux Node.js runtime before
  deployment. The refactor was source-reviewed and its public Supabase query
  path was checked with a read-only live catalog count query.
- **Verification:** `git diff --check` passed; the live Supabase query returned
  162 public performances, 706 songs, 11 ratings, 9 reviews, and 1 review
  like; `npm run build` and `npx tsc --noEmit` both exited before application
  compilation with the WSL1 launcher error.

### 2026-08-09 — Catalog performance refactor commit blocked by read-only Git metadata

- **Symptom and impact:** The verified catalog data-path changes could not be
  staged or committed, so the focused local commit remains pending.
- **Root cause / evidence:** `git add` failed with `Unable to create
  .git/index.lock: Read-only file system`; project files are writable, but the
  repository's Git metadata is mounted read-only.
- **Systems and files:** The repository Git index, `lib/data.ts`, the affected
  App Router pages, `lib/auth.ts`, `lib/profile-data.ts`, `lib/review-data.ts`,
  `lib/supabase/public.ts`, and `vercel.json`.
- **Resolution / next action:** Retry the scoped add and commit from an
  environment with writable `.git` metadata. Do not publish or push from this
  task.
- **Verification:** `git diff --check` passed; the scoped `git add` exited
  before staging and created no index lock.

### 2026-08-09 — Playlist seek can leave playback UI in stale scrub state

- **Symptom and impact:** After advancing to another playlist song, dragging
  the playback bar can leave its displayed progress frozen while YouTube
  continues playing. The song-end handoff is also skipped until the user
  clicks elsewhere, which disrupts playlist playback.
- **Root cause / evidence:** `PlayerControls` keeps `draftValue` visible until
  `pointerup`, `pointercancel`, `keyup`, or `blur`. If the pointer is released
  outside the range input and its `pointerup` is missed, the draft remains in
  place. `PlaylistPlayer` receives live timestamps but its `scrubbingRef`
  stays true, so the end-of-song logic returns early. A later click causes
  `blur`, which commits the old draft seek and clears the stale state. This
  matches the reported jump back to the original seek position.
- **Systems and files:** YouTube IFrame playback, `components/player-controls.tsx`,
  `components/playlist-player.tsx`, and the playlist transport path introduced
  with commit `7fdabbd`.
- **Resolution / next action:** Added pointer capture on drag start and
  idempotent cleanup for pointer release, cancellation, lost capture, blur,
  and keyboard completion. Run a browser regression check for releasing the
  slider outside its bounds from WSL2 or another supported runtime.
- **Verification:** `git diff --check` passed and the source diff contains only
  the targeted slider lifecycle change. `npm test`, `npm run lint`, and
  `npm run build` remain blocked before startup by the WSL1 Node launcher;
  no live browser session is attached.

## Entry template

### YYYY-MM-DD — Short incident title

- **Symptom and impact:** What failed and what it blocked.
- **Root cause / evidence:** Confirmed cause, or the best evidence collected
  when the issue remains unresolved.
- **Systems and files:** Relevant services, routes, commands, and file paths.
- **Resolution / next action:** The applied fix or the next required action.
- **Verification:** Commands, tests, deployment state, or manual steps that
  confirmed the result.

### 2026-08-09 — Video method label build verification blocked

- **Symptom and impact:** The required production build could not start, so
  the new video-detail method label has not received full Next.js build
  verification in this environment.
- **Root cause / evidence:** The repository's `npm` launcher invokes a Windows
  Node.js installation from WSL1 and exits before Next.js starts with `WSL 1
  is not supported` and `Could not determine Node.js install directory`.
- **Systems and files:** WSL1/Windows Node.js interop, `npm run build`,
  `app/video/[id]/page.tsx`, and `docs/engineering-log.md`.
- **Resolution / next action:** Run the production build from WSL2 or another
  Linux Node.js runtime before deployment.
- **Verification:** `git diff --check` passed; `npm run build` exited with code
  1 before application compilation.

### 2026-08-09 — Video method label commit blocked by read-only Git metadata

- **Symptom and impact:** The focused video-detail change could not be staged
  or committed, so the local commit remains pending.
- **Root cause / evidence:** `git add` failed with `Unable to create
  .git/index.lock: Read-only file system`; workspace files are writable, but
  the repository's Git metadata is not.
- **Systems and files:** The repository Git index, `app/video/[id]/page.tsx`,
  and `docs/engineering-log.md`.
- **Resolution / next action:** Retry the scoped add and commit from an
  environment with writable `.git` metadata; do not push or publish from this
  task.
- **Verification:** No index lock was created; `git add` exited before staging.

### 2026-08-09 — Refined v2 snapshot build verification blocked

- **Symptom and impact:** The required `npm run build` check could not start,
  so the refreshed pipeline snapshot has not received production-build
  verification in this environment.
- **Root cause / evidence:** The repository's `npm` launcher invokes a Windows
  Node.js installation from WSL1 and exits before Next.js starts with `WSL 1
  is not supported` and `Could not determine Node.js install directory`.
- **Systems and files:** WSL1/Windows Node.js interop, `npm run build`, and
  `data/pipeline-reports/`.
- **Resolution / next action:** Run the build from WSL2 or another Linux
  Node.js runtime after the database seed policy is approved.
- **Verification:** `npm run build` exited with code 1 before application
  compilation; the snapshot itself was separately checked to contain exactly
  48 source report JSONs plus `_mass_pull_summary.json`, byte-identical to the
  `refined_v2` source, with no audio, WebM, or `.part` files.

### 2026-08-09 — Refined v2 snapshot commit blocked

- **Symptom and impact:** The verified snapshot could not be committed, so
  the refreshed reports and engineering-log entry remain unstaged.
- **Root cause / evidence:** Git could not create
  `/home/torazo/code/tiny-office-web/.git/index.lock` because the repository
  metadata is mounted read-only.
- **Systems and files:** The repository Git index, `data/pipeline-reports/`,
  `scripts/seed-pipeline.mjs`, and `docs/engineering-log.md`.
- **Resolution / next action:** Retry a scoped `git add` and commit from an
  environment with writable Git metadata; do not push or publish from this
  task.
- **Verification:** `git diff --check` passed; the final scoped `git add`
  exited before staging with the same read-only-filesystem error, and no index
  lock was created.

### 2026-08-09 — Refined v2 seed command blocked

- **Symptom and impact:** The requested `npm run seed:pipeline` command could
  not start, so the database replacement could not run through the checked-in
  Node script from this shell.
- **Root cause / evidence:** The repository's `npm` launcher invokes a Windows
  Node.js installation from WSL1 and exits before the script starts with
  `WSL 1 is not supported` and `Could not determine Node.js install
  directory`.
- **Systems and files:** WSL1/Windows Node.js interop, `npm run
  seed:pipeline`, and `scripts/seed-pipeline.mjs`.
- **Resolution / next action:** Applied the same reviewed, targeted DML
  transaction through the authenticated Supabase SQL connector. Rerun the
  checked-in Node seed from WSL2 or another Linux Node.js runtime when
  available for independent script-level verification.
- **Verification:** `npm run seed:pipeline` exited with code 1 before loading
  the script; the connector transaction then produced exactly 48 performances
  and 178 songs, with no stale IDs or obsolete song rows remaining.

### 2026-08-09 — Private playlist verification and live migration blocked

- **Symptom and impact:** The account-private playlist change could not be
  fully verified with the production build, and the live Supabase RLS
  migration was not applied from this task. The repository contains the
  migration and server-side ownership checks, but the remote policy change
  still needs an approved deployment step.
- **Root cause / evidence:** Turbopack panicked while compiling CSS because
  the environment denied a child process binding to a port. The Webpack
  fallback then failed inside Next's TypeScript-output parsing. The connected
  project's existing policies still included public playlist reads when
  inspected, and the Supabase connector rejected applying the migration as an
  unapproved live database mutation.
- **Systems and files:** Next.js 16.3.0/Turbopack, the local WSL runtime,
  Supabase project policies for `public.playlists` and
  `public.playlist_tracks`, `lib/data.ts`, the playlist routes/actions, and
  `supabase/migrations/20260809173000_private_playlists.sql`.
- **Resolution / next action:** Keep the ownership filters, sign-in gates,
  private insert default, and migration in the focused change. Run the
  production build from a runtime that permits Turbopack child processes and
  apply the checked-in Supabase migration through the approved deployment
  workflow before publishing.
- **Verification:** `git diff --check` and `tsc --noEmit` passed. The existing
  lint command reports unrelated errors in playlist-player, revision-video,
  and notification components; the existing review-utils test has one
  unrelated failing expectation. A read-only policy query confirmed the
  pre-change public policies before the migration attempt.

### 2026-08-09 — Adventure player production verification blocked

- **Symptom and impact:** The new adventure route could not be fully checked
  with a production build in this environment. Targeted checks for the new
  route and shared player passed, but the full repository still cannot produce
  a build artifact here.
- **Root cause / evidence:** Next.js 16 Turbopack panicked while compiling
  `app/globals.css` because its child process could not bind to a local port
  (`Operation not permitted`). Full lint and tests also report unrelated
  pre-existing failures outside the adventure change.
- **Systems and files:** Next.js/Turbopack, the local process sandbox,
  `app/adventure/page.tsx`, `components/adventure-experience.tsx`, and
  `components/playlist-player.tsx`.
- **Resolution / next action:** Keep the targeted validation results and run
  `npm run build` from an environment that permits Turbopack child processes
  before deployment.
- **Verification:** Targeted ESLint, `tsc --noEmit`, and `git diff --check`
  passed. Full lint reports only the existing revision/notification errors,
  and the existing review utility test remains the only failing test file.

### 2026-08-09 — Adventure player commit blocked by read-only Git metadata

- **Symptom and impact:** The verified adventure-player change could not be
  staged or committed, so the focused local commit remains pending.
- **Root cause / evidence:** `git add` again failed with `Unable to create
  .git/index.lock: Read-only file system`; the workspace is writable but Git
  metadata is not.
- **Systems and files:** The repository Git index and the adventure route,
  adventure experience, header/player updates, and engineering log.
- **Resolution / next action:** Retry the scoped add and commit from an
  environment with writable `.git` metadata. Do not push or publish unless
  requested.
- **Verification:** No index lock was created; the intended files remain
  unstaged in `git status --short`.

### 2026-08-09 — Private playlist commit blocked by read-only Git metadata

- **Symptom and impact:** The focused private-playlist change could not be
  staged or committed, so the required local commit remains pending.
- **Root cause / evidence:** `git add` failed with `Unable to create
  .git/index.lock: Read-only file system`; the workspace files are writable,
  but the repository's Git metadata is not.
- **Systems and files:** The repository Git index and the private-playlist
  files listed in the preceding entry.
- **Resolution / next action:** Retry the scoped `git add` and commit from an
  environment with writable `.git` metadata. Do not push or publish unless
  requested.
- **Verification:** `git status --short` confirms the intended files remain
  unstaged and no index lock was created.

### 2026-08-09 — First setlist song did not reseek after playback moved

- **Symptom and impact:** Clicking the first song after selecting or playing a
  later song highlighted song one but left the YouTube player at its previous
  position, blocking reliable setlist navigation back to the start.
- **Root cause / evidence:** Song one starts at the provider's `initialStart`.
  The seek effect skipped whenever `startAt === initialStart`, and clicking
  song one could not change that state value, so no `seekTo` call was issued.
- **Systems and files:** `components/player-context.tsx` and
  `components/video-embed.tsx`, specifically the shared seek state and
  YouTube IFrame Player API effect.
- **Resolution / next action:** Added a monotonic `seekRequestId` that changes
  for every setlist seek, including same-timestamp clicks, and made the player
  effect consume that request instead of comparing timestamps alone.
- **Verification:** `git diff --check` passed. `npm run build` and `npm run dev`
  remain blocked before application startup by the WSL1 Node.js launcher; run
  the first-song navigation flow from WSL2 or another Linux Node runtime.

### 2026-08-09 — Playback controls validation blocked by WSL1 Node launcher

- **Symptom and impact:** The new skip buttons and seek timelines could not be
  validated with the repository's required lint or production build commands;
  local browser verification is also unavailable without a running app.
- **Root cause / evidence:** `npm run lint` and `npm run build` stopped before
  Node.js startup with `WSL 1 is not supported` and `Could not determine
  Node.js install directory`.
- **Systems and files:** WSL/Node.js interop, `components/player-controls.tsx`,
  `components/video-embed.tsx`, `components/playlist-player.tsx`, and the
  video page prop wiring.
- **Resolution / next action:** Run lint, production build, and the performance
  and playlist seeking flows from WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; both Node-based commands failed
  before application compilation or runtime startup.

### 2026-08-09 — Playback controls commit blocked by read-only Git metadata

- **Symptom and impact:** The focused playback-controls change could not be
  staged or committed in this environment, so the required local commit is
  still pending.
- **Root cause / evidence:** `git add` failed with `Unable to create
  .git/index.lock: Read-only file system`; the workspace files themselves are
  writable, but Git metadata is not.
- **Systems and files:** Repository Git index and the playback-controls files
  listed in the preceding entry.
- **Resolution / next action:** Retry the scoped `git add` and commit from an
  environment with writable `.git` metadata; no push or publication is needed.
- **Verification:** `git status --short` confirms the intended files remain
  unstaged and no index lock was created.

### 2026-08-09 — Spotify-style transport validation blocked by WSL1 Node launcher

- **Symptom and impact:** The centered playlist transport and repeat behavior
  could not be validated with lint, the production build, or a local browser
  flow in this shell.
- **Root cause / evidence:** `npm run lint` and `npm run build` stopped before
  Node.js startup with `WSL 1 is not supported` and `Could not determine
  Node.js install directory`.
- **Systems and files:** WSL/Node.js interop, `components/player-controls.tsx`
  and `components/playlist-player.tsx`.
- **Resolution / next action:** Run lint, production build, and the playlist
  repeat/transport flow from WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; both Node-based commands failed
  before application compilation or runtime startup.

### 2026-08-09 — Shuffle transport validation blocked by WSL1 Node launcher

- **Symptom and impact:** The new shuffle control and randomized playback order
  could not be validated with lint, the production build, or a local browser
  flow in this shell.
- **Root cause / evidence:** `npm run lint` and `npm run build` stopped before
  Node.js startup with `WSL 1 is not supported` and `Could not determine
  Node.js install directory`.
- **Systems and files:** WSL/Node.js interop, `components/player-controls.tsx`
  and `components/playlist-player.tsx`.
- **Resolution / next action:** Run lint, production build, and the playlist
  shuffle/transport flow from WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; both Node-based commands failed
  before application compilation or runtime startup.

### 2026-08-09 — Header and playback micro-fix validation blocked by WSL1

- **Symptom and impact:** The requested browse search, live song highlighting,
  and signed-in header identity changes could not be validated with the
  repository's automated commands or local browser flow in this shell.
- **Root cause / evidence:** `npm run build`, `npm run lint`, and `npm test`
  all stopped before Node.js startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`; the dev server therefore
  cannot be started for browser verification.
- **Systems and files:** WSL1 Node.js/npm interop, `app/page.tsx`,
  `components/header.tsx`, `components/player-context.tsx`,
  `components/video-embed.tsx`, and `components/song-row.tsx`.
- **Resolution / next action:** Run the build, lint, tests, and the search,
  profile-header, and live-highlight browser flows from WSL2 or another Linux
  Node.js runtime.
- **Verification:** `git diff --check` passed; all three Node-based commands
  failed before application compilation or test execution.

### 2026-08-09 — Partial revision resolution build verification blocked

- **Symptom and impact:** The new per-song admin revision controls could not be
  validated with the repository's automated tests, lint, or production build;
  browser verification is also unavailable without a running app.
- **Root cause / evidence:** `npm test`, `npm run lint`, and `npm run build`
  all stopped before Node.js startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node/npm interop, the revision request editor,
  review utility tests, and the shared admin header.
- **Resolution / next action:** Run the same commands and exercise a pending
  request from WSL2 or another Linux Node.js runtime before deployment.
- **Verification:** `git diff --check` passed; all three Node-based commands
  failed before application compilation or test execution.

### 2026-08-09 — Production profile reads blocked by unapplied migrations

- **Symptom and impact:** Local and production requests failed while loading
  the browse page because Supabase could not find `public.profiles` in its
  schema cache.
- **Root cause / evidence:** The connected `tiny-office-web` Supabase project
  was healthy but its migration history stopped before `public_profiles` and
  `revision_song_changes`; `public.profiles` was absent while the deployed
  app already queried it.
- **Systems and files:** Supabase project `cwwnuifsbgxyunzlmivf`,
  `supabase/migrations/20260809150000_public_profiles.sql`,
  `supabase/migrations/20260809160000_revision_song_changes.sql`, and
  `lib/profile-data.ts`.
- **Resolution / next action:** Applied both pending migrations to the
  production Supabase project. The profile migration was kept schema-only so
  existing denormalized display-name fields were not overwritten. Confirm the
  Vercel production URL after its next request; the Vercel connector did not
  expose a linked project for direct runtime verification.
- **Verification:** Migration history now includes `public_profiles` and
  `revision_song_changes`; `public.profiles` exists with RLS enabled and
  `anon`/`authenticated` read grants, and the revision title/audit columns are
  present. Supabase security advisors report only the pre-existing leaked
  password protection warning; performance findings are unrelated indexes and
  policies.

### 2026-08-09 — Revision song change validation blocked by WSL1

- **Symptom and impact:** The add/remove song revision flow could not be
  validated with the repository's required Node-based tests, lint, production
  build, or local dev server in this shell.
- **Root cause / evidence:** `npm test`, `npm run lint`, `npm run build`, and
  `npm run dev` all stopped before Node.js startup with `WSL 1 is not
  supported` and `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node/npm interop, the revision editor, review
  Server Actions, revision persistence migration, and review utility tests.
- **Resolution / next action:** Run the test, lint, production build, and
  revision flows from WSL2 or another Linux Node.js runtime after applying
  `20260809160000_revision_song_changes.sql`.
- **Verification:** `git diff --check` passed. The Node commands were attempted
  and failed before application compilation or runtime startup.

### 2026-08-09 — Revision type-check failed on inferred union types

- **Symptom and impact:** The revision feature's type check failed in
  `app/review/actions.ts` and `components/revision-editor.tsx`, blocking the
  revision build after the add/remove-song change.
- **Root cause / evidence:** The add/update/remove audit branches inferred
  incompatible literal nullability, while the editor state inferred a narrow
  union from literal `isNew` and `removed` values. The attached compiler output
  reported TS2345 at both call sites.
- **Systems and files:** TypeScript inference in the revision Server Action
  and client editor state.
- **Resolution / next action:** Added explicit `GroundTruthEdit` and
  `EditableSong[]` annotations so all branches and state updates share the
  intended types. Re-run the production build from WSL2 or another Linux Node
  runtime.
- **Verification:** `git diff --check` passed. A local `npm run build` retry
  remains blocked before Node.js startup by the existing WSL1 launcher issue.

### 2026-08-09 — Public profile build validation blocked by WSL1

- **Symptom and impact:** The new public profile identity flow could not be
  validated with the required production build in this shell, so compile-time
  and browser verification remain unavailable here.
- **Root cause / evidence:** `npm run build` stopped before Node.js startup
  with `WSL 1 is not supported` and `Could not determine Node.js install
  directory`.
- **Systems and files:** WSL1 Node/npm launcher, the public profiles
  migration, profile Server Action, profile settings UI, and profile label
  readers.
- **Resolution / next action:** Run `npm run build`, `npm run lint`, and the
  profile/review flows from WSL2 or another Linux Node.js runtime after
  applying the public profiles migration.
- **Verification:** `git diff --check` passed; both `npm run build` and the
  required `npm run dev` fallback stopped before application startup in this
  shell.

### 2026-08-09 — Review like-button follow-up build validation blocked by WSL1

- **Symptom and impact:** The TypeScript fix for the review like button could
  not be confirmed with the production build or local dev server in this
  shell.
- **Root cause / evidence:** Both `npm run build` and `npm run dev` stopped
  before Node.js startup with `WSL 1 is not supported` and `Could not
  determine Node.js install directory`.
- **Systems and files:** WSL1 Node/npm launcher and
  `components/review-like-button.tsx`.
- **Resolution / next action:** Run the production build and review like/unlike
  flow from WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; neither command reached the
  application compilation or runtime phase.

### 2026-08-09 — Social engagement build validation blocked by WSL1

- **Symptom and impact:** The new half-star rating/review slice could not be
  validated with the repository's lint, test, or production build commands;
  automated type and runtime verification is unavailable in this shell.
- **Root cause / evidence:** `npm run build`, `npm run test`, and `npm run
  lint` all stopped before starting Node with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node/npm interop, the social engagement
  migration, `app/ratings/actions.ts`, `components/rating-review-panel.tsx`,
  and the video page.
- **Resolution / next action:** Run the same commands from WSL2 or another
  Linux Node runtime, then exercise rating, review, and video-list actions in
  the browser against the connected Supabase project.
- **Verification:** `git diff --check` passed; all three Node-based commands
  failed before reaching the application or test runner.

### 2026-08-09 — Review likes build validation blocked by WSL1

- **Symptom and impact:** The review-like action and UI could not be checked
  with the repository's automated test, lint, or production build commands;
  browser verification remains unavailable in this shell.
- **Root cause / evidence:** `npm run build`, `npm run test`, and `npm run
  lint` again stopped before Node startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node/npm interop, `app/review-likes/`,
  `components/review-like-button.tsx`, `lib/data.ts`, and the review-likes
  Supabase migrations.
- **Resolution / next action:** Run the same commands and click like/unlike
  from WSL2 or another Linux Node runtime against the connected Supabase
  project.
- **Verification:** `git diff --check` passed. The live Supabase table,
  composite primary key, three RLS policies, and user foreign-key index were
  verified successfully.

### 2026-08-08 — Review workflow Node verification blocked by WSL1

- **Symptom and impact:** The new review editor, preset flow, and admin
  Server Actions could not be validated with the repository's Node-based
  tests, lint, or production build commands in this shell.
- **Root cause / evidence:** `npm test`, `npx tsc --noEmit`, and `npm run lint`
  all stopped before starting Node with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`. The bundled Windows Node
  executable also failed through WSL interop with `UtilBindVsockAnyPort`.
- **Systems and files:** WSL1 Node/npm interop, `app/review/`,
  `components/revision-editor.tsx`, `lib/review-data.ts`, and the new review
  utility tests.
- **Resolution / next action:** Run the focused tests, lint, TypeScript check,
  production build, and browser flows from WSL2 or another Linux Node runtime.
- **Verification:** `git diff --check` passed. The connected Supabase project
  accepted all review migrations; table introspection, grants, policies, and
  Supabase security advisors were checked successfully apart from the
  pre-existing Auth leaked-password-protection warning.

### 2026-08-08 — Song playlist picker runtime validation blocked

- **Symptom and impact:** The new per-song playlist picker could not be
  exercised in the local Next.js app before commit.
- **Root cause / evidence:** Both `npm run build` and the required fallback
  `npm run dev` stop before startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node.js runtime, `app/video/[id]/page.tsx`,
  `components/add-to-playlist-button.tsx`, and the existing Supabase playlist
  actions.
- **Resolution / next action:** Run the production build and click a song's
  Add to playlist control from WSL2 or the deployment environment.
- **Verification:** `git diff --check` passed; a live Supabase read confirmed
  the signed-in user has a `songs` playlist available to the picker.

### 2026-08-08 — Browse card build blocked by malformed JSX

- **Symptom and impact:** The production build failed during parsing with
  `Unterminated regexp literal` in `components/performance-card.tsx`, blocking
  deployment of the browse-card playlist action.
- **Root cause / evidence:** The card refactor left an extra closing `</div>`
  after the optional rating block, so Turbopack parsed the following JSX as
  invalid source.
- **Systems and files:** Next.js 16.3.0 Turbopack and
  `components/performance-card.tsx`.
- **Resolution / next action:** Removed the unmatched closing element. The
  repository now also requires a build or dev-flow check before commits.
- **Verification:** `git diff --check` passed. Both `npm run build` and
  `npm run dev` were attempted but are blocked before startup by the WSL1 Node
  runtime; rerun the build from WSL2 or the deployment environment.

### 2026-08-08 — Production build blocked by conflicting YouTube player types

- **Symptom and impact:** The production build compiled successfully but
  failed TypeScript validation in `components/playlist-player.tsx` because the
  inferred YouTube player lacked `loadVideoById`, `pauseVideo`, and `playVideo`.
- **Root cause / evidence:** `components/video-embed.tsx` globally augmented
  `Window.YT` with a narrower player type. The playlist player intersected that
  global type with its fuller local type, producing an incompatible constructor
  result.
- **Systems and files:** Next.js TypeScript validation,
  `components/video-embed.tsx`, and `components/playlist-player.tsx`.
- **Resolution / next action:** Aligned the global YouTube player contract with
  the full IFrame API methods used by both components.
- **Verification:** `git diff --check` passed. The production build should be
  rerun in the deployment environment; this WSL1 shell cannot start the local
  Node toolchain.

### 2026-08-08 — OAuth signup returned users away from playlists

- **Symptom and impact:** After Google signup/sign-in, users were returned to
  the browse home page and could no longer see the playlist list they had been
  using.
- **Root cause / evidence:** `components/login-form.tsx` hardcoded the OAuth
  callback destination to `next=/`. Supabase logs showed the playlist query
  succeeding before authentication, successful OAuth completion, and no
  playlist query after the redirect because the user landed on `/`.
- **Systems and files:** Google OAuth redirect construction,
  `app/login/page.tsx`, `app/auth/callback/route.ts`, and the playlists link.
- **Resolution / next action:** Preserve a safe return path through the login
  page and callback, defaulting direct login to `/playlists`; use the browser's
  current origin for OAuth redirects so a stale site URL cannot send users to a
  different host.
- **Verification:** `git diff --check` passed; Supabase auth logs showed the
  affected user's OAuth callback and playlist REST request both completing with
  successful status codes. Node lint remains unavailable in this WSL1 shell.

### 2026-08-08 — Playlist page blocked by unapplied playlist-type migration

- **Symptom and impact:** The playlists page failed at runtime with
  `Loading playlists: column playlists.playlist_type does not exist`, blocking
  playlist loading and the new song/video playlist flow.
- **Root cause / evidence:** The local
  `supabase/migrations/20260808090000_playlist_types.sql` migration existed,
  but the connected Supabase project migration history stopped before it and
  its live `public.playlists` table had no `playlist_type` column.
- **Systems and files:** Supabase `public.playlists` and
  `public.playlist_tracks`, `lib/data.ts`, and the playlist-types migration.
- **Resolution / next action:** Applied the existing `playlist_types` migration
  to the connected project. No application-code fallback was needed.
- **Verification:** Supabase migration history now includes `playlist_types`;
  SQL checks confirmed `playlists.playlist_type` is non-null with a `songs`
  default, the songs/videos constraint exists, and
  `playlist_tracks.song_index` is nullable.

### 2026-08-08 — Song/video playlist live validation blocked

- **Symptom and impact:** The new playlist player and playlist-type migration
  could not be exercised in a running Next.js app, so live YouTube switching
  and Supabase create/add/remove behavior remain unverified here.
- **Root cause / evidence:** The same WSL1 Node interop failure recurred when
  running `npm run lint` and `npx tsc --noEmit`: `WSL 1 is not supported` and
  `UtilBindVsockAnyPort ... socket failed 1`.
- **Systems and files:** WSL1 Node.js runtime, `components/playlist-player.tsx`,
  playlist server actions, and the playlist-type Supabase migration.
- **Resolution / next action:** Run the checks and browser flow from WSL2 or a
  Linux Node runtime after applying the new Supabase migration.
- **Verification:** `git diff --check` and trailing-whitespace checks passed;
  Node-based lint/typecheck could not start.

### 2026-08-08 — Playlist validation blocked by WSL Node launcher

- **Symptom and impact:** `npm run lint` and `npx tsc --noEmit` could not run,
  so automated validation of the playlist changes is unavailable in this
  shell.
- **Root cause / evidence:** The shell is running under WSL1. Both the npm
  shim and the available Windows Node executables failed before starting with
  `WSL ... UtilBindVsockAnyPort ... socket failed 1` and
  `WSL 1 is not supported`.
- **Systems and files:** WSL1 command interop, the Node.js runtime, and the
  playlist route/action/component files in this change.
- **Resolution / next action:** Run lint, TypeScript, and the Next.js dev
  server from WSL2 or another Linux Node runtime, then browser-check create,
  add, remove, and delete playlist flows.
- **Verification:** `git diff --check` passed; a thread terminal was not
  attached and no dev server could be started from this environment.

### 2026-08-08 — Local app startup blocked

- **Symptom and impact:** `npm run dev` could not start because the local
  Next.js launcher lacked execute permission; after dependencies were rebuilt,
  the app stopped on missing Supabase public environment variables.
- **Root cause / evidence:** Dependencies had been installed with incompatible
  executable permissions for the WSL environment. `.env.local` did not define
  `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- **Systems and files:** WSL Node.js dependencies, `.env.local`, and
  `lib/supabase/server.ts`.
- **Resolution / next action:** Reinstall dependencies inside WSL, then set the
  two public Supabase connection values locally and in the production host's
  environment settings.
- **Verification:** The user confirmed the updated song-seeking behavior works
  after local startup was restored.

### 2026-08-08 — Spec commit initially blocked by read-only Git metadata

- **Symptom and impact:** The normal Git command for the required approved
  only-song-mode design-spec commit failed, temporarily leaving the spec
  uncommitted.
- **Root cause / evidence:** `git add --
  docs/superpowers/specs/2026-08-08-only-song-mode-design.md` failed with
  `fatal: Unable to create '/home/torazo/code/tiny-office-web/.git/index.lock':
  Read-only file system`.
- **Systems and files:** Git metadata under `.git`,
  `docs/superpowers/specs/2026-08-08-only-song-mode-design.md`, and
  `docs/engineering-log.md`.
- **Resolution / next action:** Used the bundled Git executable with a scoped
  safe-directory override to commit the spec as `51888cc`.
- **Verification:** The spec passed `git diff --check`; the commit attempt
  reproduced the read-only Git metadata error, and `git log` later confirmed
  the successful `docs: specify only song mode` commit.

### 2026-08-08 — Production build blocked by native dependency mismatch

- **Symptom and impact:** The production Next.js build could not complete, so
  a full build verification of the only-song-mode change is unavailable.
- **Root cause / evidence:** The external Windows Node runtime loaded the
  project’s Linux dependency tree and failed to resolve
  `lightningcss.win32-x64-msvc.node` while evaluating `app/globals.css`.
  The repository contains Linux Lightning CSS binaries, not the Windows
  native binding required by that runtime.
- **Systems and files:** Next.js 16 Turbopack, Tailwind/PostCSS processing,
  `node_modules/lightningcss`, and `app/globals.css`.
- **Resolution / next action:** Run the build with a Linux/WSL Node runtime,
  or reinstall dependencies in the same environment as the runtime used for
  the build so the matching Lightning CSS optional dependency is present.
- **Verification:** TypeScript compilation, ESLint, and the five focused
  only-song-mode tests passed; `next build` reproduced the missing Windows
  Lightning CSS module error.

### 2026-08-08 — Full-video playlist validation blocked by WSL1 Node launcher

- **Symptom and impact:** The focused tests, lint, and production build for
  full-video playlist gap skipping could not start, so the changed player and
  Supabase data path remain statically reviewed but not runtime-verified here.
- **Root cause / evidence:** `npm test`, `npm run lint`, and `npm run build`
  all stopped before Node.js startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node.js/npm launcher, `components/playlist-player.tsx`,
  `lib/data.ts`, and the playlist type definitions.
- **Resolution / next action:** Run the focused tests, lint, production build,
  and a browser playback check from WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; no application command reached
  its test, lint, or build phase in this shell.

### 2026-08-08 — Full-video playlist commit blocked by read-only Git metadata

- **Symptom and impact:** The required focused local commit could not be
  created through the normal Git executable, leaving the verified source
  changes unstaged.
- **Root cause / evidence:** `git add` failed before staging with
  `fatal: Unable to create '/home/torazo/code/tiny-office-web/.git/index.lock':
  Read-only file system`.
- **Systems and files:** Git metadata under `.git` and the full-video playlist
  changes in `components/playlist-player.tsx`, `lib/data.ts`, the playlist
  types, fixture, detail component, and engineering log.
- **Resolution / next action:** Retry with the environment’s scoped Git-write
  workaround; if it remains unavailable, run the exact Git commands below
  from a writable checkout.
- **Verification:** The failed `git add` left no files staged; the working-tree
  diff continues to pass `git diff --check`.

### 2026-08-08 — Thumbnail system runtime validation blocked by WSL1 Node launcher

- **Symptom and impact:** The new YouTube thumbnail component and playlist
  thumbnail data path could not be validated with the project test, lint, or
  production build commands in this shell.
- **Root cause / evidence:** `npm test`, `npm run lint`, and `npm run build`
  all stopped before Node.js startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node.js/npm launcher, `components/youtube-thumbnail.tsx`,
  `components/performance-card.tsx`, playlist components, `lib/data.ts`, and
  `next.config.ts`.
- **Resolution / next action:** Run the checks and browser-check the YouTube
  thumbnail load and fallback behavior from WSL2 or another Linux Node.js
  runtime.
- **Verification:** `git diff --check` passed; no application command reached
  its test, lint, or build phase in this shell.

### 2026-08-08 — Final-song playback validation blocked by WSL1 Node launcher

- **Symptom and impact:** The final-song stop and playlist handoff behavior
  could not be exercised with the focused tests, lint, or production build in
  this shell.
- **Root cause / evidence:** `npm test`, `npm run lint`, and `npm run build`
  stopped before Node.js startup with `WSL 1 is not supported` and
  `Could not determine Node.js install directory`.
- **Systems and files:** WSL1 Node.js/npm launcher, `lib/only-song-mode.ts`,
  `components/video-embed.tsx`, `components/playlist-player.tsx`, and the
  focused helper tests.
- **Resolution / next action:** Run the focused tests and browser-check the
  standalone stop and multi-item playlist handoff from WSL2 or another Linux
  Node.js runtime.
- **Verification:** `git diff --check` passed; no application command reached
  its test, lint, or build phase in this shell.

### 2026-08-08 — Revision video playback validation blocked by WSL1 Node launcher

- **Symptom and impact:** The new revision editor YouTube embed and clip
  playback controls could not be exercised with the production build or a
  browser flow in this shell.
- **Root cause / evidence:** `npm run build` stopped before Node.js startup
  with `WSL 1 is not supported` and `Could not determine Node.js install
  directory`.
- **Systems and files:** WSL1 Node.js/npm launcher,
  `components/revision-video-player.tsx`, and
  `components/revision-editor.tsx`.
- **Resolution / next action:** Run the production build and browser-check
  current-clip playback, seeking, and song switching from WSL2 or another
  Linux Node.js runtime.
- **Verification:** `git diff --check` passed; the build did not reach the
  application compilation phase in this shell.

### 2026-08-31 — Production build blocked by Turbopack process restriction

- **Symptom and impact:** `npm run build` could not complete, preventing
  production-build validation of the current application state.
- **Root cause / evidence:** Next.js 16.3.0 Turbopack failed while processing
  `app/globals.css`; both sandboxed and elevated executions reported
  `creating new process`, `binding to a port`, and `Operation not permitted
  (os error 1)`.
- **Systems and files:** Next.js/Turbopack build runtime and
  `app/globals.css`.
- **Resolution / next action:** Run the build in an environment that permits
  Turbopack's local helper process and port binding; investigate the runtime
  policy if the failure reproduces there.
- **Verification:** Retried `npm run build` with elevated execution; both
  attempts failed with the same error before application compilation finished.

### 2026-08-09 — Ground-truth save result type-check failure

- **Symptom and impact:** The deployment build compiled the application but
  failed TypeScript checking because `allConfirmed` was inferred as possibly
  undefined in the admin ground-truth success messages.
- **Root cause / evidence:** The inferred return type of `saveGroundTruth`
  combined error returns and the success return without a discriminated
  `error: null` branch.
- **Systems and files:** `app/review/actions.ts`, specifically the direct
  save and truth-request approval actions.
- **Resolution / next action:** Added an explicit success/error union and
  narrowed with `result.error !== null`. Rerun the deployment build to verify
  the complete application after this patch.
- **Verification:** `git diff --check` passed; the local `npm run build` was
  blocked before startup by the existing WSL1 Node launcher limitation.

### 2026-08-09 — Truth request decision missing from Server Action form data

- **Symptom and impact:** Admins clicking **Apply as main truth** or
  **Reject request** received `Invalid request decision`, so pending truth
  requests could not be resolved.
- **Root cause / evidence:** The clicked button’s `name/value` was not present
  in the Server Action `FormData` for this form setup, leaving `decision`
  empty when `resolveTruthRequest` validated it.
- **Systems and files:** `components/revision-editor.tsx` and
  `app/review/actions.ts`.
- **Resolution / next action:** Added a hidden `decision` field and set its
  value synchronously from each approve/reject button before submission.
  Re-test both resolution paths in the deployed browser flow.
- **Verification:** `git diff --check` passed; local Node-based build
  verification remains blocked by the WSL1 launcher limitation.

### 2026-08-09 — Boundary confirmation validation blocked by WSL1 Node launcher

- **Symptom and impact:** The per-boundary confirmation controls and updated
  ground-truth action could not be exercised with the focused test suite or a
  production build in this shell.
- **Root cause / evidence:** `npm test` stopped before Node.js startup with
  `WSL 1 is not supported` and `Could not determine Node.js install
  directory`.
- **Systems and files:** WSL1 Node.js/npm launcher,
  `components/revision-editor.tsx`, `app/review/actions.ts`,
  `lib/review-utils.ts`, and the ground-truth audit migration.
- **Resolution / next action:** Run the focused tests, production build, and
  browser-check the admin confirmation choices from WSL2 or another Linux
  Node.js runtime.
- **Verification:** Supabase confirmed the new audit columns and security
  advisors returned only the existing leaked-password-protection warning;
  `git diff --check` passed.

### 2026-08-09 — Request comparison and notification validation blocked by WSL1 Node launcher

- **Symptom and impact:** The admin request comparison table and requester
  notification banner could not be exercised with the production build or a
  browser flow in this shell.
- **Root cause / evidence:** `npm run build` stopped before Node.js startup
  with `WSL 1 is not supported` and `Could not determine Node.js install
  directory`.
- **Systems and files:** WSL1 Node.js/npm launcher,
  `components/revision-editor.tsx`, `components/header.tsx`, and
  `components/truth-request-notification.tsx`.
- **Resolution / next action:** Run the production build and browser-check
  request comparison, approval notification, and notification dismissal from
  WSL2 or another Linux Node.js runtime.
- **Verification:** `git diff --check` passed; the build did not reach the
  application compilation phase in this shell.

### 2027-01-02 — Random pick ignored the site's player and autoplay

- **Symptom and impact:** On Random pick, autoplay could not be changed and the
  switch elsewhere had no effect. The player bar did not show its songs, and the
  music stopped on leaving the page.
- **Root cause / evidence:** The page played through the playlist player, which
  creates its own YouTube player with its own settings. Each concert page also
  kept its own copy of autoplay and Only songs.
- **Systems and files:** `lib/concert-playback.ts`, `lib/playback-queue.ts`,
  `components/random-pick.tsx`, `components/player-context.tsx`,
  `components/player-bar.tsx`.
- **Resolution / next action:** The site player now plays the random queue and
  holds the only copy of the settings. The rules are in `docs/keep-playing.md`.
  Playlists still use their own player.
- **Verification:** Lint, types, tests and production build passed. Checked with
  real YouTube playback at desktop and phone sizes, and signed in with pretend
  data.
