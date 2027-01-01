import assert from "node:assert/strict";
import test from "node:test";

const {
  CATALOG_BATCH_SIZE,
  MAX_RESTORED_CATALOG_COUNT,
  MAX_SAVED_CATALOG_COUNT,
  mergeCatalogCards,
  normalizeCatalogCount,
  parseCatalogCountCookie,
  sliceCatalogPage,
  sortForBrowse,
  toCatalogCard,
} = await import("../lib/browse-catalog.ts");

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

function loadAll(cards) {
  const seen = [];
  for (let offset = 0, hasMore = true; hasMore;) {
    const page = sliceCatalogPage(cards, offset, CATALOG_BATCH_SIZE);
    seen.push(...page.performances.map((card) => card.videoId));
    ({ nextOffset: offset, hasMore } = page);
  }
  return seen;
}

test("fully tied concerts keep one order whatever order the database returns", () => {
  const tied = Array.from({ length: 40 }, (_, index) => performance(`video-${String(index).padStart(2, "0")}`));
  const expected = tied.map((item) => item.videoId);
  const shuffled = [...tied].sort((left, right) => (left.videoId.at(-1) < right.videoId.at(-1) ? 1 : -1));
  assert.deepEqual(sortForBrowse(tied).map((item) => item.videoId), expected);
  assert.deepEqual(sortForBrowse(shuffled).map((item) => item.videoId), expected);
});

test("Load more reaches every concert exactly once", () => {
  const catalog = Array.from({ length: 41 }, (_, index) => performance(`video-${index}`, { confidence: { avg: index % 3, min: 0 } }));
  const seen = loadAll(sortForBrowse(catalog).map(toCatalogCard));
  assert.equal(seen.length, 41);
  assert.equal(new Set(seen).size, 41);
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

test("a refresh renders the remembered count in one page", () => {
  const cards = Array.from({ length: 50 }, (_, index) => toCatalogCard(performance(`video-${index}`)));
  const page = sliceCatalogPage(cards, 0, parseCatalogCountCookie("48"));
  assert.equal(page.performances.length, 48);
  assert.equal(page.nextOffset, 48);
  assert.equal(page.hasMore, true);
  assert.equal(sliceCatalogPage(cards, 48, 12).hasMore, false);
  assert.deepEqual(sliceCatalogPage(cards, 500, 12), { performances: [], hasMore: false, nextOffset: 500 });
});

test("a missing or tampered count cookie is ignored or limited", () => {
  for (const value of [undefined, "", "abc", "-5", "1e9", "12; x", "99999999999"]) {
    assert.equal(parseCatalogCountCookie(value), null);
  }
  assert.equal(parseCatalogCountCookie("3"), CATALOG_BATCH_SIZE);
  assert.equal(parseCatalogCountCookie("999999"), MAX_RESTORED_CATALOG_COUNT);
  assert.equal(normalizeCatalogCount(Number.NaN), CATALOG_BATCH_SIZE);
  assert.equal(normalizeCatalogCount(480, MAX_SAVED_CATALOG_COUNT), MAX_SAVED_CATALOG_COUNT);
});

test("merging keeps the newest copy of a concert and never repeats one", () => {
  const fresh = [{ videoId: "a", avgRating: 5 }, { videoId: "b", avgRating: null }];
  const older = [{ videoId: "a", avgRating: 1 }, { videoId: "c", avgRating: 2 }];
  assert.deepEqual(mergeCatalogCards(fresh, older), [fresh[0], fresh[1], older[1]]);
});

test("cards carry a song count, not the setlist", () => {
  const card = toCatalogCard(performance("a"));
  assert.equal(card.songCount, 1);
  assert.ok(!JSON.stringify(card).includes("Secret setlist"));
});
