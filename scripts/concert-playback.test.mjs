import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { ConcertPlayback, canMove, parseSavedPlayback, parseSavedQueue } = await import("../lib/concert-playback.ts");
const { insertNext } = await import("../lib/playback-queue.ts");
const { claimPlayback } = await import("../lib/active-player.ts");

const song = (index, clipStart, clipEnd) => ({ index, title: `Song ${index}`, clipStart, clipEnd, confidence: 90, suspect: false });
const concert = (videoId) => ({ videoId, artist: videoId, duration: 300, songs: [song(1, 10, 100), song(2, 120, 290)] });
const preferences = { onlySongs: false, autoplay: true, settings: { gapSeconds: 1, fadeOutSeconds: 0, fadeInSeconds: 0, cutAudience: true, builtInFade: false } };
const settle = async () => { for (let index = 0; index < 10; index += 1) await Promise.resolve(); };

/** A stand-in YouTube player whose clock follows the mocked one. */
function setup(t, storage = new Map(), chosen = {}) {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000_000 });
  t.mock.method(performance, "now", () => Date.now());
  const log = { isFrozen: false, unplayable: new Set(), heard: [], mounts: [], loads: [], advances: [], destroyed: 0, progress: [] };
  let events;
  let time = 0;
  let state = 5;
  const change = (data) => { state = data; events.onStateChange({ data, target: player }); };
  const player = {
    getCurrentTime: () => time, getDuration: () => 300, getPlayerState: () => state, getVolume: () => 80, setVolume: (volume) => { log.volume = volume; },
    loadVideoById: (id, start) => {
      log.loads.push([id, start]);
      time = start;
      if (log.unplayable.has(id)) { state = -1; queueMicrotask(() => events.onError()); } else if (log.isFrozen) state = -1;
      else change(1);
    },
    playVideo: () => { if (!log.isFrozen) change(1); }, pauseVideo: () => change(2), seekTo: (seconds) => { time = seconds; }, destroy() {},
  };
  const playback = new ConcertPlayback({
    mountVideo: async (videoId, start, nextEvents) => {
      log.mounts.push([videoId, start]);
      events = nextEvents;
      time = start;
      return { frame: { dataset: {}, style: {} }, destroy: () => { log.destroyed += 1; } };
    },
    fetchNextConcert: async () => concert("next"),
    recordProgress: (videoId, seconds) => log.progress.push([videoId, Math.round(seconds)]),
    onSongStarted() {},
    onQueueItemStarted: ({ item }) => log.heard.push(item.song === null ? item.videoId : `${item.videoId}${item.song}`),
    storage: () => ({ getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) }),
  });
  if (chosen) playback.setPreferences({ ...preferences, ...chosen });
  playback.onAdvance((previous, next) => log.advances.push([previous.videoId, next.videoId]));
  return {
    playback, log, storage,
    ready: async () => { await settle(); events.onReady({ target: player }); },
    end: () => { time = 300; change(0); },
    start: () => change(1),
    async run(seconds) {
      for (let step = 0; step < seconds * 4; step += 1) {
        if (state === 1) time += 0.25;
        t.mock.timers.tick(250);
        await settle();
      }
    },
  };
}

test("a played concert outlives its page; one that was only opened does not", async (t) => {
  const { playback, log, ready, run } = setup(t);
  playback.cue(concert("a"), 10);
  await ready();
  playback.leave("a");
  assert.equal(playback.getState().concert, null);
  assert.equal(log.destroyed, 1);

  playback.cue(concert("a"), 10);
  await ready();
  playback.resume();
  await run(5);
  playback.leave("a");
  await run(5);
  assert.equal(Math.round(playback.getState().time), 20);
  assert.equal(log.destroyed, 1);
});

test("opening another concert never replaces a started one; playing it does, in the same iframe", async (t) => {
  const { playback, log, ready } = setup(t);
  playback.play(concert("a"), 10);
  await ready();
  playback.pause();
  playback.cue(concert("b"), 0);
  assert.equal(playback.getState().concert.videoId, "a");
  playback.play(concert("b"), 120);
  assert.deepEqual(log.loads, [["b", 120]]);
  assert.equal(log.mounts.length, 1);
  assert.equal(playback.getState().isPlaying, true);
});

test("only songs mode skips the talking and stays in play through the gap", async (t) => {
  const { playback, ready, run } = setup(t);
  playback.play(concert("a"), 98);
  playback.setPreferences({ onlySongs: true });
  await ready();
  await run(2.5);
  assert.equal(playback.getState().isPlaying, true);
  await run(3);
  assert.ok(playback.getState().time >= 120 && playback.getState().time < 125, `${playback.getState().time}`);
});

test("pausing in the gap between songs keeps it paused at the next song", async (t) => {
  const { playback, ready, run } = setup(t);
  playback.play(concert("a"), 99);
  playback.setPreferences({ onlySongs: true });
  await ready();
  await run(1.25);
  playback.pause();
  await run(5);
  assert.equal(playback.getState().isPlaying, false);
  assert.equal(playback.getState().time, 120);
});

test("the next concert starts by itself after the countdown, unless it is cancelled", async (t) => {
  const { playback, log, ready, end, run } = setup(t);
  playback.play(concert("a"), 290);
  await ready();
  await run(1);
  end();
  assert.equal(playback.getState().countdown, 5);
  playback.cancelCountdown();
  await run(8);
  assert.deepEqual(log.advances, []);
  end();
  await run(6);
  assert.deepEqual(log.advances, [["a", "next"]]);
  assert.deepEqual(log.loads, [["next", 10]]);
});

test("pressing play again replaces a player that stopped reacting", async (t) => {
  const { playback, log, ready, run } = setup(t);
  log.isFrozen = true;
  playback.play(concert("a"), 50);
  await ready();
  await run(2);
  playback.resume();
  assert.equal(log.mounts.length, 1);
  await run(5);
  log.isFrozen = false;
  playback.resume();
  await ready();
  assert.deepEqual([log.destroyed, log.mounts], [1, [["a", 50], ["a", 50]]]);
  assert.equal(playback.getState().isPlaying, true);
});

test("another player starting pauses this one", async (t) => {
  const { playback, ready } = setup(t);
  playback.play(concert("a"), 10);
  await ready();
  claimPlayback({}, () => {});
  assert.equal(playback.getState().isPlaying, false);
});

test("listening time is recorded away from the concert page", async (t) => {
  const { playback, log, ready, run } = setup(t);
  playback.play(concert("a"), 10);
  await ready();
  playback.leave("a");
  await run(31);
  assert.deepEqual(log.progress, [["a", 15], ["a", 15]]);
});

test("a page load brings the bar back paused at the same time; closing forgets it", async (t) => {
  const first = setup(t);
  first.playback.play(concert("a"), 10);
  await first.ready();
  await first.run(20);
  first.playback.save();
  t.mock.timers.reset();

  const second = setup(t, first.storage, null);
  second.playback.hydrate();
  await second.ready();
  const state = second.playback.getState();
  assert.deepEqual([state.concert.videoId, Math.round(state.time), state.isStarted, state.isPlaying], ["a", 30, true, false]);
  second.playback.close();
  assert.equal(second.storage.has("tiny-office:player-bar"), false);
});

test("the page counts as covered until the last dialog closes", (t) => {
  const { playback } = setup(t);
  const first = playback.coverPage();
  const second = playback.coverPage();
  first();
  first();
  assert.equal(playback.getState().isPageCovered, true);
  second();
  assert.equal(playback.getState().isPageCovered, false);
});

test("damaged saved playback is ignored", () => {
  for (const text of [null, "", "{", "{}", '{"concert":{"videoId":"a"}}', JSON.stringify({ concert: { ...concert("a"), songs: [{}] }, time: 5 })]) {
    assert.equal(parseSavedPlayback(text), null);
  }
});

const songQueue = (...keys) => ({
  kind: "songs", position: 0, resumeAt: null,
  items: keys.map((key) => ({ videoId: key[0], song: Number(key[1]) })),
  concerts: Object.fromEntries(["a", "b", "c", "d"].map((id) => [id, concert(id)])),
});
const concertQueue = (...ids) => ({ ...songQueue(), kind: "concerts", items: ids.map((videoId) => ({ videoId, song: null })) });
const place = ({ playback }) => {
  const { concert: { videoId }, queue, isQueuePlaying, isPlaying, time } = playback.getState();
  return [videoId, queue?.items[queue.position].song ?? null, isQueuePlaying, isPlaying, Math.round(time)];
};

test("a queue plays each song from its start to its end, with a gap between them", async (t) => {
  const player = setup(t);
  player.playback.startQueue(songQueue("a2", "b1", "c1"));
  await player.ready();
  assert.deepEqual(place(player), ["a", 2, true, true, 120]);
  player.playback.seek(288);
  await player.run(2.25);
  assert.equal(player.log.loads.length, 0);
  await player.run(1);
  assert.deepEqual(player.log.loads, [["b", 10]]);
  assert.deepEqual(player.log.heard, ["a2", "b1"]);
  assert.deepEqual(player.log.advances, [], "the page the visitor is on does not follow a random queue");
});

test("songs fade out and in, and the volume always comes back", async (t) => {
  const player = setup(t, undefined, { settings: { ...preferences.settings, fadeOutSeconds: 2, fadeInSeconds: 1 } });
  player.playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  player.playback.seek(97);
  await player.run(4);
  assert.ok(player.log.volume < 80, `${player.log.volume}`);
  await player.run(3);
  assert.equal(place(player)[0], "b");
  assert.equal(player.log.volume, 80);
});

test("with autoplay off a queued song stops at its end; play repeats it and next goes on", async (t) => {
  const player = setup(t, undefined, { autoplay: false });
  player.playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  player.playback.seek(99);
  await player.run(4);
  assert.deepEqual(place(player), ["a", 1, true, false, 100]);
  player.playback.resume();
  assert.deepEqual(place(player), ["a", 1, true, true, 10]);
  player.playback.move("next");
  assert.deepEqual(place(player), ["b", 1, true, true, 10]);
});

test("autoplay can be switched at the last moment", async (t) => {
  const player = setup(t);
  player.playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  player.playback.seek(99);
  await player.run(1.5);
  player.playback.setPreferences({ autoplay: false });
  await player.run(5);
  assert.deepEqual(place(player), ["a", 1, true, false, 100]);
  player.playback.setPreferences({ autoplay: true });
  player.playback.resume();
  assert.deepEqual(place(player), ["b", 1, true, true, 10]);
});

test("pausing in the gap before the next queued song keeps it paused", async (t) => {
  const player = setup(t);
  player.playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  player.playback.seek(99);
  await player.run(1.5);
  player.playback.pause();
  await player.run(5);
  assert.deepEqual(place(player), ["a", 1, true, false, 100]);
});

test("next and previous follow the queue and stop at its ends", async (t) => {
  const player = setup(t);
  const { playback } = player;
  playback.startQueue(songQueue("a1", "b2"));
  await player.ready();
  assert.equal(canMove(playback.getState(), "previous"), false);
  playback.move("next");
  assert.deepEqual(place(player), ["b", 2, true, true, 120]);
  assert.equal(canMove(playback.getState(), "next"), false);
  playback.move("next");
  playback.move("previous");
  assert.deepEqual(place(player), ["a", 1, true, true, 10]);
});

test("whole concerts follow the queue after the countdown, and the last one stops", async (t) => {
  const player = setup(t);
  player.playback.startQueue(concertQueue("a", "b"));
  await player.ready();
  await player.run(100);
  assert.equal(place(player)[0], "a", "a whole concert does not stop after its first song");
  player.end();
  assert.equal(player.playback.getState().nextConcert.videoId, "b");
  await player.run(6);
  assert.deepEqual(place(player).slice(0, 4), ["b", null, true, true]);
  player.end();
  await player.run(8);
  assert.equal(player.playback.getState().countdown, null);
  assert.equal(place(player)[0], "b");
});

test("playing something else makes the queue wait, and it picks up where it was", async (t) => {
  const player = setup(t);
  const { playback } = player;
  playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  await player.run(20);
  playback.play(concert("d"), 10);
  assert.equal(playback.getState().isQueuePlaying, false);
  await settle();
  assert.equal(playback.getState().nextConcert.videoId, "next", "autoplay is the usual one again");
  playback.resumeQueue();
  assert.deepEqual(place(player), ["a", 1, true, true, 30]);
  playback.close();
  assert.equal(playback.getState().queue.resumeAt, 30);
});

test("the timeline keeps the queue; picking a song on the concert page leaves it", async (t) => {
  const player = setup(t);
  const { playback } = player;
  playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  playback.seek(125, false);
  assert.equal(place(player)[1], 1, "not while still dragging");
  playback.seek(130);
  assert.deepEqual(place(player), ["a", 2, true, true, 130]);
  assert.deepEqual(player.log.heard, ["a1", "a2"]);
  playback.pickSong(10);
  await player.run(100);
  assert.deepEqual([place(player)[0], place(player)[2]], ["a", false]);
});

test("videos YouTube refuses are skipped, in the direction the visitor was going, but not endlessly", async (t) => {
  const player = setup(t);
  const { playback, log } = player;
  log.unplayable.add("b");
  playback.startQueue(songQueue("a1", "b1", "c1"));
  await player.ready();
  playback.move("next");
  await settle();
  assert.deepEqual([place(player)[0], playback.getState().problem], ["c", "skipped"]);
  playback.move("previous");
  await settle();
  assert.equal(place(player)[0], "a");

  ["a", "b", "c", "d"].forEach((id) => log.unplayable.add(id));
  log.loads.length = 0;
  playback.startQueue(songQueue("b1", "c1", "d1", "a1", "b2", "c2", "d2", "a2"));
  await settle();
  assert.equal(log.loads.length, 5);
  assert.deepEqual([playback.getState().problem, playback.getState().isPlaying], ["unplayable", false]);
});

test("a loading video counts as playing for a moment, and can be paused", async (t) => {
  const player = setup(t);
  const { playback, log } = player;
  playback.startQueue(songQueue("a1", "b1", "c1"));
  await player.ready();
  log.isFrozen = true;
  playback.move("next");
  assert.equal(playback.getState().isPlaying, true);
  await player.run(5);
  assert.equal(playback.getState().isPlaying, false);

  playback.move("next");
  playback.pause();
  player.start();
  assert.equal(playback.getState().isPlaying, false, "YouTube started it after all");
  await player.run(2);
  player.start();
  assert.equal(playback.getState().isPlaying, true, "a later press on the video itself counts");
});

test("moving to the talk plays it as talk, and the song after it joins when it starts", async (t) => {
  const player = setup(t);
  const { playback, log } = player;
  playback.startQueue(songQueue("a1", "b1"));
  await player.ready();
  playback.seek(112);
  assert.deepEqual([place(player)[1], playback.getState().isBetweenSongs, log.heard], [1, true, ["a1"]]);
  await player.run(6);
  assert.deepEqual([place(player)[1], playback.getState().isBetweenSongs, log.heard], [1, true, ["a1"]]);
  assert.equal(place(player)[4], 118, "the clock runs during the talk");
  await player.run(3);
  assert.deepEqual([place(player)[1], playback.getState().isBetweenSongs, log.heard], [2, false, ["a1", "a2"]]);
  playback.seek(289);
  await player.run(3);
  assert.equal(place(player)[0], "b", "the queue goes on after that song");
});

test("talk after the last song plays to the end of the concert, then the queue goes on", async (t) => {
  const player = setup(t);
  player.playback.startQueue(songQueue("a2", "b1"));
  await player.ready();
  player.playback.seek(293);
  await player.run(4);
  assert.deepEqual([place(player)[0], player.playback.getState().isBetweenSongs], ["a", true]);
  player.end();
  await player.run(2);
  assert.deepEqual([place(player)[0], player.playback.getState().isBetweenSongs], ["b", false]);
});

test("a refresh during the talk stays in the talk", async (t) => {
  const first = setup(t);
  first.playback.startQueue(songQueue("a1", "b1"));
  await first.ready();
  first.playback.seek(112);
  first.playback.pause();
  first.playback.save();
  t.mock.timers.reset();
  const second = setup(t, first.storage, null);
  second.playback.hydrate();
  assert.deepEqual([place(second)[4], second.playback.getState().isBetweenSongs], [112, true]);
});

test("switching Only songs off brings back the talk it was about to skip", async (t) => {
  const fades = { settings: { ...preferences.settings, gapSeconds: 2, fadeOutSeconds: 2, fadeInSeconds: 1 }, onlySongs: true };
  for (const [name, start, wait] of [["fade", 97, 2], ["gap", 97, 4], ["last fade", 287, 2], ["countdown", 287, 5]]) {
    const player = setup(t, undefined, fades);
    player.playback.startQueue(concertQueue("a", "b"));
    await player.ready();
    player.playback.seek(start);
    await player.run(wait);
    player.playback.setPreferences({ onlySongs: false });
    const { time } = player.playback.getState();
    await player.run(8);
    const state = player.playback.getState();
    assert.deepEqual([name, state.concert.videoId, state.isPlaying, state.countdown, Math.round(state.time - time)], [name, "a", true, null, 8]);
    assert.equal(player.log.volume, 80, name);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});

test("a song picked from the playing concert only moves a queue of whole concerts", async (t) => {
  const player = setup(t);
  player.playback.startQueue(concertQueue("a", "b"));
  await player.ready();
  player.playback.pickSong(120);
  assert.deepEqual(place(player), ["a", null, true, true, 120]);
  player.end();
  await player.run(6);
  assert.equal(place(player)[0], "b");
});

test("new song times without the current song let it end, and the queue goes on", async (t) => {
  const player = setup(t);
  const { playback } = player;
  playback.startQueue({ ...songQueue("a1", "a1", "b1"), items: [{ videoId: "a", song: 1 }, { videoId: "b", song: 1 }] });
  await player.ready();
  playback.updateConcert({ ...concert("a"), songs: [song(2, 120, 290)] });
  assert.deepEqual(place(player), ["a", 1, true, true, 10]);
  const { queue } = playback.getState();
  playback.updateConcert({ ...concert("a"), songs: [song(2, 120, 290)] });
  assert.equal(playback.getState().queue, queue, "the same times change nothing");
  await player.run(92);
  assert.equal(place(player)[0], "b");
});

test("a refresh brings back the queue, its place and the settings", async (t) => {
  const first = setup(t, undefined, { autoplay: false });
  first.playback.startQueue(songQueue("a1", "b1"));
  await first.ready();
  first.playback.move("next");
  await first.run(20);
  first.playback.save();
  t.mock.timers.reset();

  const second = setup(t, first.storage, null);
  second.playback.hydrate();
  await second.ready();
  assert.deepEqual(place(second), ["b", 1, true, false, 30]);
  assert.equal(second.playback.getState().autoplay, false);
  second.playback.move("previous");
  assert.equal(place(second)[0], "a");
});

test("a refresh near the end of a concert keeps the queued item", async (t) => {
  // Song 2 ends with its concert here, so its last seconds are also the concert's.
  const ending = { ...concert("a"), songs: [song(1, 10, 100), song(2, 120, 300)] };
  const withEnding = (queue) => ({ ...queue, concerts: { ...queue.concerts, a: ending } });
  const cases = [
    ["inside the last song", withEnding(songQueue("a2", "b1")), 297, ["a", 2, true, false, 297], false],
    ["last song finished", withEnding(songQueue("a2", "b1")), 300, ["a", 2, true, false, 120], false],
    ["talk at the very end", songQueue("a2", "b1"), 298, ["a", 2, true, false, 120], false],
    ["whole concert", concertQueue("a", "b"), 290, ["a", null, true, false, 290], false],
    ["whole concert at its end", concertQueue("a", "b"), 298, ["a", null, true, false, 10], false],
  ];
  for (const [name, queue, time, expected, isBetweenSongs] of cases) {
    const first = setup(t, undefined, { autoplay: false });
    first.playback.startQueue({ ...queue, position: 0 });
    await first.ready();
    if (time === 300) {
      first.playback.seek(299);
      await first.run(3);
      assert.equal(first.playback.getState().time, 300, name);
    } else {
      first.playback.seek(time);
      first.playback.pause();
    }
    first.playback.save();
    t.mock.timers.reset();
    t.mock.restoreAll();
    const second = setup(t, first.storage, null);
    second.playback.hydrate();
    assert.deepEqual([name, place(second), second.playback.getState().isBetweenSongs], [name, expected, isBetweenSongs]);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});

test("a waiting queue picks up inside its item, and starts an item over that had ended", async (t) => {
  for (const [name, queue, time, expected] of [
    ["whole concert", concertQueue("a", "b"), 200, 200],
    ["whole concert at its end", concertQueue("a", "b"), 298, 10],
    ["whole concert finished", concertQueue("a", "b"), 300, 10],
    ["inside the last song", songQueue("a2", "b1"), 285, 285],
    ["talk at the very end", songQueue("a2", "b1"), 298, 120],
  ]) {
    const player = setup(t, undefined, { autoplay: false });
    player.playback.startQueue(queue);
    await player.ready();
    if (time === 300) player.end();
    else player.playback.seek(time);
    player.playback.pause();
    player.playback.play(concert("d"), 10);
    player.playback.resumeQueue();
    assert.deepEqual([name, ...place(player)], [name, "a", queue.items[0].song, true, true, expected]);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});

/** The same concert with other cuts. */
const recut = (first, second) => ({ ...concert("a"), songs: [song(1, ...first), song(2, ...second)] });

test("a waiting queue keeps its song and its talk when the song times change", async (t) => {
  for (const [name, time, update, expected, isBetweenSongs] of [
    ["the song before now covers the place", 122, recut([10, 124], [125, 290]), 125, false],
    ["the song now starts a minute later", 130, recut([10, 100], [180, 290]), 180, false],
    ["the song now ends before the place", 280, recut([10, 50], [60, 200]), 60, false],
    ["the place is still inside", 150, recut([10, 124], [125, 290]), 150, false],
    ["talk stays talk", 112, recut([10, 90], [115, 290]), 112, true],
    ["talk that became the song before", 112, recut([10, 115], [125, 290]), 125, false],
  ]) {
    for (const isReloaded of [false, true]) {
      let player = setup(t);
      player.playback.startQueue(songQueue("a2", "b1"));
      await player.ready();
      player.playback.seek(time);
      player.playback.play(concert("d"), 10);
      if (isReloaded) {
        player.playback.save();
        t.mock.timers.reset();
        t.mock.restoreAll();
        player = setup(t, player.storage, null);
        player.playback.hydrate();
        await player.ready();
      }
      player.playback.updateConcert(update);
      player.playback.resumeQueue();
      assert.deepEqual([name, isReloaded, ...place(player), player.playback.getState().isBetweenSongs], [name, isReloaded, "a", 2, true, true, expected, isBetweenSongs]);
      t.mock.timers.reset();
      t.mock.restoreAll();
    }
  }
});

test("the current queued song keeps the times it started with, also after a refresh", async (t) => {
  for (const [name, time, played] of [["in the song", 122, ["a", 2, 125]], ["in the talk before it", 112, ["a", 2, 122]]]) {
    for (const isReloaded of [false, true]) {
      let player = setup(t);
      player.playback.startQueue(songQueue("a2", "b1"));
      await player.ready();
      player.playback.seek(time);
      player.playback.pause();
      if (isReloaded) {
        player.playback.save();
        t.mock.timers.reset();
        t.mock.restoreAll();
        player = setup(t, player.storage, null);
        player.playback.hydrate();
        await player.ready();
      }
      player.playback.updateConcert(recut([10, 124], [125, 290]));
      assert.deepEqual(place(player), ["a", 2, true, false, time]);
      player.playback.resume();
      await player.run(time === 112 ? 10 : 3);
      const [videoId, index, , , now] = place(player);
      assert.deepEqual([name, isReloaded, videoId, index, now], [name, isReloaded, ...played]);
      assert.equal(player.playback.getState().isBetweenSongs, false);
      t.mock.timers.reset();
      t.mock.restoreAll();
    }
  }
});

test("new times count from the next song on, whenever they arrive", async (t) => {
  for (const [name, wait, concertId, update, expected] of [
    ["same concert, while playing", 2, "a", recut([10, 130], [145, 290]), 145],
    ["same concert, in the gap", 11, "a", recut([10, 130], [145, 290]), 145],
    ["other concert, in the gap", 11, "b", { ...concert("b"), songs: [song(1, 30, 100)] }, 30],
  ]) {
    const player = setup(t, undefined, { settings: { ...preferences.settings, gapSeconds: 4 } });
    player.playback.startQueue(songQueue("a1", concertId === "a" ? "a2" : "b1"));
    await player.ready();
    player.playback.seek(90);
    await player.run(wait);
    player.playback.updateConcert(update);
    await player.run(15 - wait);
    const [videoId, , , isPlaying, time] = place(player);
    assert.deepEqual([name, videoId, isPlaying, time], [name, concertId, true, expected + 1]);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});

test("new times during a fade leave the song its old end", async (t) => {
  const player = setup(t, undefined, { settings: { ...preferences.settings, fadeOutSeconds: 4 } });
  player.playback.startQueue(songQueue("a2", "a1"));
  await player.ready();
  player.playback.seek(287);
  await player.run(1);
  player.playback.updateConcert(recut([20, 100], [120, 299]));
  await player.run(4);
  assert.deepEqual(place(player).slice(0, 4), ["a", 1, true, true]);
  assert.ok(player.playback.getState().time >= 20);
  assert.equal(player.playback.getState().concert.songs[1].clipEnd, 299);
});

test("new times wait for the current song, then reach the concert and the waiting queue", async (t) => {
  const player = setup(t);
  player.playback.startQueue(songQueue("a2", "b1"));
  await player.ready();
  const update = recut([10, 124], [125, 290]);
  player.playback.updateConcert(update);
  assert.equal(player.playback.getState().concert.songs[1].clipStart, 120);
  player.playback.pickSong(125);
  const { concert: shown, queue, isQueuePlaying } = player.playback.getState();
  assert.deepEqual([shown, queue.concerts.a, isQueuePlaying], [update, update, false]);
});

test("new times count at once for a whole concert", async (t) => {
  const player = setup(t);
  player.playback.startQueue(concertQueue("a", "b"));
  await player.ready();
  const update = recut([10, 90], [145, 290]);
  player.playback.updateConcert(update);
  assert.equal(player.playback.getState().concert, update);
});

test("a concert outside a queue, left at its very end, starts over after a refresh", async (t) => {
  for (const [time, expected] of [[290, 290], [298, 0], [300, 0]]) {
    const first = setup(t);
    first.playback.play(concert("a"), time);
    await first.ready();
    first.playback.pause();
    first.playback.save();
    t.mock.timers.reset();
    t.mock.restoreAll();
    const second = setup(t, first.storage, null);
    second.playback.hydrate();
    assert.deepEqual(place(second), ["a", null, false, false, expected]);
    t.mock.timers.reset();
    t.mock.restoreAll();
  }
});

test("settings are shared by everything played, and account defaults never undo a choice", async (t) => {
  const player = setup(t, undefined, null);
  const { playback } = player;
  const fromAccount = { ...preferences.settings, gapSeconds: 7 };
  playback.offerSettings(fromAccount);
  assert.equal(playback.getState().settings.gapSeconds, 7);
  playback.setPreferences({ autoplay: false, settings: { ...fromAccount, gapSeconds: 3 } });
  playback.offerSettings(fromAccount);
  playback.play(concert("a"), 10);
  playback.close();
  playback.cue(concert("b"), 10);
  const { autoplay, settings } = playback.getState();
  assert.deepEqual([autoplay, settings.gapSeconds], [false, 3]);
});

test("an item played again comes right after the current one, once", () => {
  const queue = { ...songQueue("a1", "b1", "c1", "a2"), position: 1 };
  const { items } = insertNext(queue, { videoId: "a", song: 2 });
  assert.deepEqual(items.map(({ videoId, song: number }) => `${videoId}${number}`), ["a1", "b1", "a2", "c1"]);
});

test("damaged saved queues are ignored", () => {
  const queue = songQueue("a1");
  assert.equal(parseSavedQueue(JSON.stringify(queue), null).position, 0);
  for (const bad of [null, "{", "{}", JSON.stringify({ ...queue, items: [{}] }), JSON.stringify({ ...queue, concerts: { a: {} } }), JSON.stringify({ ...queue, items: [{ videoId: "z", song: 1 }] })]) {
    assert.equal(parseSavedQueue(bad, null), null);
  }
  assert.equal(parseSavedQueue(JSON.stringify(queue), '{"position":9}'), null);
});
