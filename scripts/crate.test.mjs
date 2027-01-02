import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { Crate, formatCratePlace, GENRES, packRecord, parseCratePlace, sleeveAt, unpackRecord } = await import("../lib/crate.ts");
const { BEHIND, CrateMotion, IN_FRONT, poseAt, SLOT_COUNT } = await import("../lib/crate-motion.ts");
const { buildSearchIndex, searchCrate } = await import("../lib/crate-search.ts");

const song = (index, title) => ({ index, title, clipStart: index * 100, clipEnd: index * 100 + 90, overlapDetected: false, fadeOutStart: null, fadeOutEnd: null });
const record = (videoId, genre, artist = videoId, titles = ["One", "Two"]) => ({
  videoId, artist, genre, focus: 50, duration: 900, rating: null, ratingCount: 0, songs: titles.map((title, index) => song(index + 1, title)),
});
/** `counts[genre]` concerts in each genre. */
const crateOf = (counts) => Crate.from(counts.flatMap((count, genre) => Array.from({ length: count }, (_, index) => record(`g${genre}-${index}`, genre))));
const motionFor = (crate, index) => new CrateMotion(index, crate.length, (place) => crate.isDivider(place));
const settle = (motion) => { let frames = 0; while (motion.tick(1 / 60) && frames < 600) frames += 1; return frames; };

test("the crate puts a divider in front of each genre that has concerts", () => {
  const crate = crateOf([2, 0, 1]);
  assert.equal(crate.length, 5);
  assert.deepEqual(crate.sections.map(({ genre, start, count }) => [genre, start, count]), [[0, 0, 2], [2, 3, 1]]);
  assert.equal(crate.itemAt(3).kind, "divider");
  assert.equal(crate.recordAt(4).videoId, "g2-0");
  assert.equal(crate.indexOf("g2-0"), 4);
  assert.equal(crate.itemAt(5), undefined);
});

test("a divider never stays in front", () => {
  const crate = crateOf([2, 0, 1]);
  assert.equal(crate.settle(0), 1);
  assert.equal(crate.settle(0, -1), 1);
  assert.equal(crate.settle(3), 4);
  assert.equal(crate.settle(3, -1), 2);
  assert.equal(crate.settle(99), 4);
});

test("a part of the crate has the same places as the whole", () => {
  const crate = crateOf([30, 30]);
  const part = Crate.fromSlice(JSON.parse(JSON.stringify(crate.slice(20, 35))));
  assert.equal(part.isComplete, false);
  assert.equal(crate.isComplete, true);
  assert.equal(part.length, crate.length);
  assert.deepEqual(part.recordAt(25), crate.recordAt(25));
  assert.equal(part.recordAt(5), undefined);
  assert.equal(part.itemAt(31).kind, "divider");
});

test("song times and fades survive the trip to the browser", () => {
  const original = record("a", 1);
  Object.assign(original.songs[1], { overlapDetected: true, fadeOutStart: 280, fadeOutEnd: 290 });
  assert.deepEqual(unpackRecord(JSON.parse(JSON.stringify(packRecord(original)))), original);
});

test("the remembered place ignores anything damaged", () => {
  const place = { videoId: "w0BPaY6_9hs", isSpread: true };
  assert.deepEqual(parseCratePlace(formatCratePlace(place)), place);
  for (const value of [undefined, "", "w0BPaY6_9hs", "a b.crate", "w0BPaY6_9hs.other", "<script>.crate"]) assert.equal(parseCratePlace(value), null);
});

test("neighbors never have the same sleeve", () => {
  for (let index = 0; index < 40; index += 1) assert.notEqual(sleeveAt(index).paper, sleeveAt(index + 1).paper);
});

test("every listed concert has a genre that exists, and a face position in the picture", () => {
  const entries = Object.entries(JSON.parse(readFileSync(new URL("../data/genres.json", import.meta.url), "utf8")));
  assert.ok(entries.length >= 299);
  for (const [videoId, { genre, focus }] of entries) {
    assert.match(videoId, /^[\w-]{11}$/);
    assert.ok(GENRES.includes(genre) && genre !== "New arrivals", `${videoId}: ${genre}`);
    assert.ok(focus === undefined || (focus >= 0 && focus <= 100), videoId);
  }
});

test("flipping goes one record at a time, past dividers, and stops at both ends", () => {
  const crate = crateOf([2, 2]);
  const motion = motionFor(crate, 1);
  const seen = [1];
  while (motion.step(1)) seen.push(motion.targetIndex);
  assert.deepEqual(seen, [1, 2, 4, 5]);
  settle(motion);
  assert.equal(motion.targetIndex, 5);
  while (motion.step(-1));
  settle(motion);
  assert.equal(motion.targetIndex, 1);
});

test("turning back halfway never jumps", () => {
  const motion = motionFor(crateOf([40]), 10);
  let before = motion.x;
  for (let frame = 0; frame < 120; frame += 1) {
    if (frame === 0) motion.step(1);
    if (frame === 8) motion.step(-1);
    if (frame === 14) motion.goTo(30);
    if (frame === 22) motion.goTo(2);
    motion.tick(1 / 60);
    assert.ok(Math.abs(motion.x - before) < 0.45, `frame ${frame} moved ${motion.x - before}`);
    before = motion.x;
  }
  settle(motion);
  assert.equal(motion.targetIndex, 2);
});

test("a jump across 1,500 concerts is short, and lands with the right neighbors", () => {
  const crate = crateOf([500, 500, 500]);
  const motion = motionFor(crate, 1);
  motion.goTo(1400);
  assert.ok(Math.abs(motion.target - motion.x) <= SLOT_COUNT + IN_FRONT);
  assert.ok(settle(motion) < 120);
  const p = Math.round(motion.x);
  for (let depth = -IN_FRONT; depth <= BEHIND; depth += 1) assert.equal(motion.indexAt(p + depth), 1400 + depth);
  motion.goTo(3);
  settle(motion);
  assert.equal(motion.indexAt(Math.round(motion.x)), 3);
});

test("each record on screen keeps its own slot", () => {
  const motion = motionFor(crateOf([200, 200]), 1);
  motion.goTo(300);
  while (motion.tick(1 / 60)) {
    const slots = motion.positions().map((p) => ((p % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT);
    assert.equal(new Set(slots).size, slots.length);
  }
});

test("a short pull is one record, a tiny one is none, and there is no throwing", () => {
  const drag = (records) => {
    const motion = motionFor(crateOf([50]), 10);
    motion.startDrag();
    motion.dragBy(records);
    motion.tick(1 / 60);
    motion.endDrag();
    settle(motion);
    return motion.targetIndex;
  };
  assert.equal(drag(0.15), 10);
  assert.equal(drag(0.4), 11);
  assert.equal(drag(-0.4), 9);
  assert.equal(drag(3), 13);
  assert.equal(drag(-40), 1);
});

test("a record moves smoothly through the front place", () => {
  for (const key of ["y", "rise", "tilt", "scale", "shade", "opacity"]) {
    assert.ok(Math.abs(poseAt(0.001, 7)[key] - poseAt(-0.001, 7)[key]) < 0.1, key);
  }
});

test("search finds artists first, then songs, and forgives a typing mistake", () => {
  const crate = Crate.from([record("aaaaa", 0, "Sunny Hill", ["Rain"]), record("bbbbb", 0, "Blue Rain", ["Sunny"]), record("ccccc", 1, "Ólafur", ["Don't Go"])]);
  const index = buildSearchIndex(crate);
  const find = (query) => searchCrate(index, query).map((entry) => entry.record.videoId);
  assert.deepEqual(find("rain"), ["bbbbb", "aaaaa"]);
  assert.deepEqual(find("olafur"), ["ccccc"]);
  assert.deepEqual(find("dont go"), ["ccccc"]);
  assert.deepEqual(find("sunyn"), find("sunny"));
  assert.deepEqual(find("ccccc"), ["ccccc"]);
  assert.deepEqual(find("zzzzzz"), []);
  assert.deepEqual(find("  "), []);
});
