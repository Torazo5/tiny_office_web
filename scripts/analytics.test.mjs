import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";

// Node cannot load .tsx files, but this one has no JSX in it.
registerHooks({
  load: (url, context, next) => url.endsWith(".tsx")
    ? { format: "module", source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8")), shortCircuit: true }
    : next(url, context),
});

test("blocked storage never stops what the visitor asked for", async (t) => {
  const blocked = { getItem() { throw new DOMException("Blocked", "SecurityError"); }, setItem() {} };
  globalThis.window = { location: { pathname: "/" }, localStorage: blocked, sessionStorage: blocked };
  t.after(() => { delete globalThis.window; });
  const { trackEvent } = await import("../components/analytics.tsx");
  assert.doesNotThrow(() => trackEvent({ eventName: "adventure_started" }));
});
