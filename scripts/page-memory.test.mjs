import assert from "node:assert/strict";
import test from "node:test";

const { openPagePlace } = await import("../lib/page-memory.ts");

function visit({ key, type = "navigate", url = "https://tiny.test/video/a" }) {
  const { pathname, search } = new URL(url);
  globalThis.window.location = { href: url, pathname, search };
  globalThis.window.navigation = key ? { currentEntry: { key } } : undefined;
  globalThis.performance.getEntriesByType = () => [{ type, name: url }];
}

test.beforeEach(() => {
  const store = new Map();
  globalThis.window = { sessionStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } };
});

test("a refresh or Back finds the place, a new visit starts fresh", () => {
  visit({ key: "entry-1" });
  const place = openPagePlace("concert");
  place.save({ time: 42 });
  assert.deepEqual(openPagePlace("concert").read(), { time: 42 });
  assert.equal(openPagePlace("queue").read(), undefined);
  visit({ key: "entry-2" });
  assert.equal(openPagePlace("concert").read(), undefined);
});

test("a save made while leaving lands on the page that was left", () => {
  visit({ key: "entry-1" });
  const place = openPagePlace("concert");
  visit({ key: "entry-2" });
  place.save({ time: 99 });
  assert.equal(openPagePlace("concert").read(), undefined);
  visit({ key: "entry-1" });
  assert.deepEqual(openPagePlace("concert").read(), { time: 99 });
});

test("without history keys only a refresh restores", () => {
  visit({});
  openPagePlace("concert").save({ time: 7 });
  assert.equal(openPagePlace("concert").read(), undefined);
  visit({ type: "reload" });
  assert.deepEqual(openPagePlace("concert").read(), { time: 7 });
});

test("blocked or damaged storage never throws", () => {
  visit({ key: "entry-1" });
  globalThis.window.sessionStorage = { getItem: () => "{not json", setItem: () => { throw new Error("quota"); } };
  const place = openPagePlace("concert");
  assert.equal(place.read(), undefined);
  assert.doesNotThrow(() => place.save({ time: 1 }));
});
