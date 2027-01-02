import assert from "node:assert/strict";
import test from "node:test";

const { buildTimeline, resolveTimelinePress, sectionAtTime } = await import("../lib/song-timeline.ts");

const clip = (clipStart, clipEnd) => ({ clipStart, clipEnd });
const songs = [clip(10, 110), clip(130, 330)];
const middle = (section) => section.left + section.width / 2;

test("songs and talking fill the bar in order, songs sized by length", () => {
  const timeline = buildTimeline(songs, 400, 800);
  assert.deepEqual(timeline.map(({ kind, song, start, end }) => [kind, song, start, end]), [
    ["talk", null, 0, 10], ["song", 0, 10, 110], ["talk", null, 110, 130], ["song", 1, 130, 330], ["talk", null, 330, 400],
  ]);
  assert.equal(timeline[3].width, timeline[1].width * 2);
  assert.ok(Math.abs(timeline.at(-1).left + timeline.at(-1).width - 800) < 1e-6);
});

test("pressing another song goes to its start, wherever it is pressed", () => {
  const timeline = buildTimeline(songs, 400, 800);
  const second = timeline[3];
  for (const x of [second.left + 1, middle(second), second.left + second.width - 1]) {
    assert.equal(resolveTimelinePress(timeline, x, 50).time, 130);
  }
});

test("pressing inside the playing song goes to that exact point, never past its end", () => {
  const timeline = buildTimeline(songs, 400, 800);
  assert.ok(Math.abs(resolveTimelinePress(timeline, middle(timeline[3]), 200).time - 230) < 1e-6);
  const atEdge = resolveTimelinePress(timeline, timeline[3].left + timeline[3].width - 0.001, 200).time;
  assert.equal(sectionAtTime(timeline, atEdge).song, 1);
});

test("pressing talking goes there, or to the next song in only songs mode", () => {
  const timeline = buildTimeline(songs, 400, 800);
  const talk = timeline[2];
  assert.equal(resolveTimelinePress(timeline, middle(talk), 50).time, 120);
  assert.equal(resolveTimelinePress(timeline, middle(talk), 50, true).time, 130);
  assert.equal(resolveTimelinePress(timeline, middle(timeline[4]), 50, true), null);
});

test("short songs keep room to be pressed on a phone", () => {
  const many = Array.from({ length: 11 }, (_, index) => clip(index * 100, index * 100 + (index === 4 ? 2 : 95)));
  const timeline = buildTimeline(many, 1100, 366);
  for (const section of timeline.filter(({ kind }) => kind === "song")) {
    assert.ok(section.width >= 24 - 1e-9, `${section.song}: ${section.width}`);
    assert.equal(resolveTimelinePress(timeline, middle(section), -1).time, section.start);
  }
  assert.ok(Math.abs(timeline.reduce((total, { width }) => total + width, 0) - 366) < 1e-6);
});

test("damaged song maps still give a usable bar", () => {
  const overlapping = buildTimeline([clip(0, 120), clip(100, 200), clip(150, 150), clip(300, 180)], 200, 400);
  assert.deepEqual(overlapping.map(({ start, end }) => [start, end]), [[0, 100], [100, 200]]);
  const unmapped = buildTimeline([], 400, 800);
  assert.equal(unmapped.length, 1);
  assert.equal(resolveTimelinePress(unmapped, 200, 300).time, 100);
  assert.deepEqual(buildTimeline(songs, 400, 0), []);
});
