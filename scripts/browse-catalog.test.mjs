import assert from "node:assert/strict";
import test from "node:test";

const { sortForBrowse } = await import("../lib/browse-catalog.ts");

function performance(videoId, overrides = {}) {
  return {
    videoId,
    artist: "Same Artist",
    sourceTitle: `${videoId}: Tiny Desk Concert`,
    concertSlug: videoId,
    date: null,
    duration: 900,
    method: "comments",
    songs: [{ index: 1, title: "Secret setlist" }],
    confidence: { avg: 80, min: 70 },
    verified: true,
    avgRating: null,
    ratingCount: 0,
    reviews: [],
    ...overrides,
  };
}

test("fully tied concerts keep one order whatever order the database returns", () => {
  const tied = Array.from({ length: 40 }, (_, index) => performance(`video-${String(index).padStart(2, "0")}`));
  const expected = tied.map((item) => item.videoId);
  const shuffled = [...tied].sort((left, right) => (left.videoId.at(-1) < right.videoId.at(-1) ? 1 : -1));
  assert.deepEqual(sortForBrowse(tied).map((item) => item.videoId), expected);
  assert.deepEqual(sortForBrowse(shuffled).map((item) => item.videoId), expected);
});

test("verified and high-confidence concerts come first, then artists in order", () => {
  const sorted = sortForBrowse([
    performance("d", { verified: false, confidence: { avg: 99, min: 0 } }),
    performance("c", { confidence: { avg: 60, min: 0 } }),
    performance("b", { artist: "Zebra" }),
    performance("a", { artist: "Émile" }),
  ]);
  assert.deepEqual(sorted.map((item) => item.videoId), ["a", "b", "c", "d"]);
});
