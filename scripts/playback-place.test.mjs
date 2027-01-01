import assert from "node:assert/strict";
import test from "node:test";

const { parseConcertPlace, playlistTrackKey, restoreQueuePlace } = await import("../lib/playback-place.ts");

const tracks = [
  { performanceVideoId: "a", songIndex: 1, clipStart: 10, clipEnd: 100 },
  { performanceVideoId: "a", songIndex: 2, clipStart: 120, clipEnd: 200 },
  { performanceVideoId: "b", songIndex: null, clipStart: 30, clipEnd: 900 },
];
const place = (track, time, rest = {}) => ({ track: playlistTrackKey(track), time, isLooping: false, shuffle: null, ...rest });

test("a concert place is restored, or starts over once it was finished", () => {
  assert.deepEqual(parseConcertPlace({ time: 61.5, onlySongs: true, autoplay: false }, 900), { time: 61.5, onlySongs: true, autoplay: false });
  assert.equal(parseConcertPlace({ time: 898 }, 900).time, 0);
  assert.equal(parseConcertPlace({ time: 5000 }, 900).time, 0);
});

test("damaged concert places are ignored", () => {
  for (const value of [undefined, null, "61", {}, { time: "61" }, { time: -1 }, { time: Number.NaN }]) {
    assert.equal(parseConcertPlace(value, 900), null);
  }
});

test("a queue resumes the same track and time, even after the list changed", () => {
  assert.deepEqual(restoreQueuePlace(place(tracks[1], 150), tracks), { index: 1, time: 150, isLooping: false, shuffle: null });
  assert.equal(restoreQueuePlace(place(tracks[1], 150), tracks.slice(1)).index, 0);
  assert.equal(restoreQueuePlace(place(tracks[0], 50), tracks.slice(1)), null);
});

test("a time outside the clip falls back to its start", () => {
  assert.equal(restoreQueuePlace(place(tracks[1], 5), tracks).time, 120);
  assert.equal(restoreQueuePlace(place(tracks[1], 200), tracks).time, 120);
  assert.equal(restoreQueuePlace(place(tracks[2], 5), tracks).time, 5);
});

test("a shuffle order is only reused when it still describes the same tracks", () => {
  const order = [tracks[2], tracks[0], tracks[1]].map(playlistTrackKey);
  const saved = place(tracks[0], 50, { shuffle: { order, position: 1 } });
  assert.deepEqual(restoreQueuePlace(saved, tracks).shuffle, { order: [2, 0, 1], position: 1 });
  assert.equal(restoreQueuePlace({ ...saved, shuffle: { order, position: 0 } }, tracks).shuffle, null);
  assert.equal(restoreQueuePlace({ ...saved, shuffle: { order: order.slice(1), position: 0 } }, tracks).shuffle, null);
});
