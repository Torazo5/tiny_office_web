import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { ConcertPlayback, parseSavedPlayback } = await import("../lib/concert-playback.ts");
const { claimPlayback } = await import("../lib/active-player.ts");

const song = (index, clipStart, clipEnd) => ({ index, title: `Song ${index}`, clipStart, clipEnd, confidence: 90, suspect: false });
const concert = (videoId) => ({ videoId, artist: videoId, duration: 300, songs: [song(1, 10, 100), song(2, 120, 290)] });
const preferences = { onlySongs: false, autoplay: true, settings: { gapSeconds: 1, fadeOutSeconds: 0, fadeInSeconds: 0, cutAudience: true, builtInFade: false } };
const settle = async () => { for (let index = 0; index < 10; index += 1) await Promise.resolve(); };

/** A stand-in YouTube player whose clock follows the mocked one. */
function setup(t, storage = new Map()) {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000_000 });
  const log = { isFrozen: false, mounts: [], loads: [], advances: [], destroyed: 0, progress: [] };
  let events;
  let time = 0;
  let state = 5;
  const change = (data) => { state = data; events.onStateChange({ data, target: player }); };
  const player = {
    getCurrentTime: () => time, getDuration: () => 300, getPlayerState: () => state, getVolume: () => 80, setVolume: (volume) => { log.volume = volume; },
    loadVideoById: (id, start) => { log.loads.push([id, start]); time = start; change(1); },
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
    storage: () => ({ getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) }),
  });
  playback.onAdvance((previous, next) => log.advances.push([previous.videoId, next.videoId]));
  return {
    playback, log, storage,
    ready: async () => { await settle(); events.onReady({ target: player }); },
    end: () => { time = 300; change(0); },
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
  playback.cue(concert("a"), 10, preferences);
  await ready();
  playback.leave("a");
  assert.equal(playback.getState().concert, null);
  assert.equal(log.destroyed, 1);

  playback.cue(concert("a"), 10, preferences);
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
  playback.play(concert("a"), 10, preferences);
  await ready();
  playback.pause();
  playback.cue(concert("b"), 0, preferences);
  assert.equal(playback.getState().concert.videoId, "a");
  playback.play(concert("b"), 120, preferences);
  assert.deepEqual(log.loads, [["b", 120]]);
  assert.equal(log.mounts.length, 1);
  assert.equal(playback.getState().isPlaying, true);
});

test("only songs mode skips the talking and stays in play through the gap", async (t) => {
  const { playback, ready, run } = setup(t);
  playback.play(concert("a"), 98, { ...preferences, onlySongs: true });
  await ready();
  await run(2.5);
  assert.equal(playback.getState().isPlaying, true);
  await run(3);
  assert.ok(playback.getState().time >= 120 && playback.getState().time < 125, `${playback.getState().time}`);
});

test("pausing in the gap between songs keeps it paused at the next song", async (t) => {
  const { playback, ready, run } = setup(t);
  playback.play(concert("a"), 99, { ...preferences, onlySongs: true });
  await ready();
  await run(1.25);
  playback.pause();
  await run(5);
  assert.equal(playback.getState().isPlaying, false);
  assert.equal(playback.getState().time, 120);
});

test("the next concert starts by itself after the countdown, unless it is cancelled", async (t) => {
  const { playback, log, ready, end, run } = setup(t);
  playback.play(concert("a"), 290, preferences);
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
  playback.play(concert("a"), 50, preferences);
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
  playback.play(concert("a"), 10, preferences);
  await ready();
  claimPlayback({}, () => {});
  assert.equal(playback.getState().isPlaying, false);
});

test("listening time is recorded away from the concert page", async (t) => {
  const { playback, log, ready, run } = setup(t);
  playback.play(concert("a"), 10, preferences);
  await ready();
  playback.leave("a");
  await run(31);
  assert.deepEqual(log.progress, [["a", 15], ["a", 15]]);
});

test("a page load brings the bar back paused at the same time; closing forgets it", async (t) => {
  const first = setup(t);
  first.playback.play(concert("a"), 10, preferences);
  await first.ready();
  await first.run(20);
  first.playback.save();
  t.mock.timers.reset();

  const second = setup(t, first.storage);
  second.playback.hydrate();
  await second.ready();
  const state = second.playback.getState();
  assert.deepEqual([state.concert.videoId, Math.round(state.time), state.isStarted, state.isPlaying], ["a", 30, true, false]);
  second.playback.close();
  assert.equal(second.storage.size, 0);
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
