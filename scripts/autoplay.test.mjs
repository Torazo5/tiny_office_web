import assert from "node:assert/strict";
import test from "node:test";

const { chooseAutoplayVideoId } = await import("../lib/autoplay.ts");

test("autoplay chooses a different video", () => {
  assert.equal(chooseAutoplayVideoId(["current", "next", "third"], "current", () => 0), "next");
  assert.equal(chooseAutoplayVideoId(["current", "next", "third"], "current", () => 0.99), "third");
});

test("autoplay de-duplicates candidates and stops when no other video exists", () => {
  assert.equal(chooseAutoplayVideoId(["current", "next", "next"], "current", () => 0.5), "next");
  assert.equal(chooseAutoplayVideoId(["current", "current"], "current"), null);
});

test("autoplay weights a signed-in listener's most-played concerts", () => {
  const candidates = [
    { videoId: "current", weight: 100 },
    { videoId: "occasionally-played", weight: 1 },
    { videoId: "most-played", weight: 9 },
  ];

  assert.equal(chooseAutoplayVideoId(candidates, "current", () => 0), "occasionally-played");
  assert.equal(chooseAutoplayVideoId(candidates, "current", () => 0.1), "most-played");
  assert.equal(chooseAutoplayVideoId(candidates, "current", () => 0.99), "most-played");
});
