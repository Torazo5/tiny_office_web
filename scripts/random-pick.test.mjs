import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { randomPickItems, shuffledQueue } = await import("../lib/random-pick.ts");
const { addRecentlyPlayed, parseRecentlyPlayed } = await import("../lib/recently-played.ts");

const song = (index, clipStart, clipEnd) => ({ index, title: `Song ${index}`, clipStart, clipEnd });
const concerts = [
  { videoId: "a", artist: "A", duration: 900, songs: [song(1, 10, 69.9), song(2, 100, 160), song(3, 300, 300), song(4, 400, 700)] },
  { videoId: "b", artist: "B", duration: 600, songs: [] },
  { videoId: "c", artist: "C", duration: 0, songs: [song(1, 0, 200)] },
];

test("random pick leaves out clips shorter than a minute and broken times", () => {
  assert.deepEqual(randomPickItems(concerts, "songs"), [{ videoId: "a", song: 2 }, { videoId: "a", song: 4 }, { videoId: "c", song: 1 }]);
  assert.deepEqual(randomPickItems(concerts, "concerts"), [{ videoId: "a", song: null }, { videoId: "b", song: null }]);
});

test("a queue has everything once and can start with a given pick", () => {
  const first = { videoId: "c", song: 1 };
  const queue = shuffledQueue(concerts, "songs", first);
  assert.deepEqual(queue.items[0], first);
  assert.equal(new Set(queue.items.map(({ videoId, song: number }) => `${videoId}${number}`)).size, 3);
  assert.equal(queue.items.length, 3);
  assert.equal(shuffledQueue([], "songs"), null);
});

test("recently played keeps the newest first, once, and reads the older format", () => {
  const old = JSON.stringify([{ index: 1, position: 1, title: "T", artist: "A", performanceLabel: "L", performanceVideoId: "a", songIndex: 2, clipStart: 0, clipEnd: 9, duration: 9, songClips: [] }, { broken: true }]);
  assert.deepEqual(parseRecentlyPlayed(old), [{ videoId: "a", song: 2, title: "T", artist: "A" }]);
  let text = addRecentlyPlayed(old, { videoId: "b", song: null, title: "B", artist: "B" });
  text = addRecentlyPlayed(text, { videoId: "a", song: 2, title: "T", artist: "A" });
  assert.deepEqual(parseRecentlyPlayed(text).map(({ videoId }) => videoId), ["a", "b"]);
  for (let index = 0; index < 20; index += 1) text = addRecentlyPlayed(text, { videoId: `v${index}`, song: 1, title: "", artist: "" });
  assert.equal(parseRecentlyPlayed(text).length, 12);
  assert.deepEqual(parseRecentlyPlayed("{"), []);
});
