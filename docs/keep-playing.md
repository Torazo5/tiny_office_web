# Keep playing while you move around: proof of concept (2027-01-02)

**Does it work with YouTube? Yes.** One YouTube player stays alive while the
pages around it change. The video is never reloaded; only its position on
screen changes.

## Measured

Production build, real YouTube playback, a Chromium browser (Orca's built-in
one) at 1440x900. Times come from YouTube's own messages, not from our code.

- Concert, home, search, playlists, Back x3, Forward: the video advanced
  31.35 s in 31.35 s of real time. Same iframe, no reload, no pause or buffering.
- Scrolling a concert page moves the video into the bar and back, still playing.
- Also checked: section clicks, dragging, keyboard, playing another concert,
  a playlist against the bar, refresh, close, Only songs, and autoplay to the
  next concert. Phone layouts at 390x844, 320x640 and 844x390 (emulated).

## How it behaves

- The bar appears once something has played. A concert you only opened does not
  follow you.
- On the playing concert's own page the video sits in its usual place, with a
  slim bar below. Scroll past the video and it moves into the bar.
- Another concert's page shows a picture with a play button. Nothing changes
  until you press it or pick a song there.
- Press another song to go to its start. Press or drag inside the playing song
  to go to that point. Talking is a thin dotted line, not a block.
- Every song is at least 24px wide, so very short songs look longer than they
  are. Songs whose saved length is zero or negative get no section.
- A playlist or the review page pauses the bar, and the other way
  round. The bar stays, so you can carry on.
- After a refresh the bar comes back paused at the same point. Browsers block
  sound that starts by itself after a page load.
- Autoplay continues in the bar and leaves you on the page you are on. If you
  are on the finished concert's page, that page follows.

## Settings and the random queue

Autoplay, Only songs, and gaps and fades exist once, in the site player. The bar,
Random pick and every concert page show and change the same ones, and they last
as long as the tab. An account's default gaps and fades apply until the listener
chooses others. Playlists still have their own player and settings.

Random pick gives the site player a shuffled queue of songs or whole concerts:

- **Next and previous move through the queue**, in the bar too. Songs inside a
  whole concert are reached on the bar's timeline.
- **Autoplay on:** a song is followed by the next one with the chosen gap and
  fades; a whole concert by the next one after the usual countdown.
- **Autoplay off:** playback stops at the end of the song or concert. Play then
  repeats the song, and next goes on. The switch counts until the last moment.
- **The queue never changes the page you are on.** The next item plays in the bar.
- **Play something else** (a concert, or a song in the crate or on a concert page)
  and it plays as usual, with the usual autoplay. The queue waits on Random pick,
  under "Pick up where you left off". Closing the player does the same.
- **Whole concerts:** a song picked from the concert that is playing only moves
  within it. The queue goes on after the concert.
- **Moving on the bar's timeline keeps the queue:** it goes on after the song you
  moved to. Talk plays as talk, and the song after it joins when it starts.
- **Only songs switched off while it skips the talk** plays that talk after all.
- **New song times for a concert** wait while a song of it is current in the
  queue, playing or paused: that song keeps the times it started with, and the
  next one uses the new times. Everywhere else they count at once. In a waiting
  queue, a place outside the song's new times moves to its start.
- **Something played again** from "Recently played" comes next, and the rest follows.
- **Videos YouTube refuses are skipped**, also with autoplay off. After five in a
  row it stops and says so.
- A refresh brings back the queue, paused, at the same point. At its end it stops.
- A song or concert left at its very end starts over, after a refresh and under
  "Pick up where you left off". The queue never changes to another song by itself.
- Songs under a minute are left out, because such short times are rarely right.

## What still stops the music

These load a new document. The bar then returns paused at the same point:

- signing in, by email or Google
- refreshing, or typing an address
- the first click after a new version is deployed, in a tab that was already open

Signing out redirects inside the app, so it should keep playing (not tested).
Previewing a listening preset while signed out used to reload the page; it no
longer does.

## YouTube's rules

Read on 2027-01-02:
[Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality),
[Developer Policies](https://developers.google.com/youtube/terms/developer-policies),
[policy guide](https://developers.google.com/youtube/terms/developer-policies-guide),
[IFrame API](https://developers.google.com/youtube/iframe_api_reference).

- At least 200x200px. We use 356x200 on desktop and about 226x200 on a phone.
  YouTube recommends 480x270 for widescreen players, so we are under that.
- Nothing may be drawn over the player. The bar's video is above everything
  else, and the slim bar hides if it would cover the video on the page. Dialogs
  on a concert page can still cover the video there, as they did before.
- YouTube's control bar and full-screen button are off, through its documented
  `controls` and `fs` settings. That also removes its captions, quality and
  full-screen buttons on the concert page, because one player serves both places.
  The title, share button, pause button and YouTube logo still show on hover.
  The policies forbid hiding or disabling YouTube's links, so those stay.
- No background play, and no sound without the video. That is why the bar cannot
  be minimised while playing.
- Autoplay only when more than half the player is visible, one at a time.
- These pages say nothing for or against a player that stays on screen. That is
  our reading, not YouTube's approval. Autoplay in a hidden browser tab, which
  the site already had, is the part closest to the background-play rule.

**The cost on a phone:** the bar takes 297px of an 844px screen, and the
widescreen picture has black bands. Held sideways it takes more than half the
height. The video cannot be shorter; trimming the rest would save about 35px.

## Seen once

After a next-concert hand-off, YouTube's player froze on black. It had been
switched between phone and desktop emulation while alive. It did not happen in
five later hand-offs (four desktop, one phone). Pressing play twice now replaces a frozen
player; that recovery is covered by a test, not seen with a real freeze.

## Not tested

Real iPhone or Android, Safari, Firefox, locked screen, signed-in accounts
(listening history, sign-in while playing, real playlists), the review page's
player, ads, and screen readers. Phones normally stop YouTube when the screen
locks.

## To ship it properly

1. Try it on a real iPhone. Starting sound after switching videos is the most
   likely thing to be blocked there.
2. Decide whether the phone bar's size is acceptable in the redesign.
3. Move playlists into the same player, so they also follow you. Random pick is
   already there, and its queue (`lib/playback-queue.ts`) could carry a playlist.
4. Ask YouTube, or accept the risk, on hidden-tab autoplay.
5. Fix the few concerts with broken song times; their sections are only as good
   as the data.

## Where the code is

`lib/concert-playback.ts` is the player, outside React. `lib/song-timeline.ts`
turns a press into a song and time. `lib/active-player.ts` keeps one player
going at a time. `lib/random-pick.ts` shuffles, and `components/random-pick.tsx`
is its page. `components/player-bar.tsx` sits in the root layout, and
`app/api/next-concert` picks what autoplay plays next.
