import assert from "node:assert/strict";
import test from "node:test";
import { isListedAdmin } from "../lib/admin-users.ts";
import { exchangeErrorCode, returnedSignInError } from "../lib/sign-in-error.ts";
import { safeNext } from "../lib/safe-next.ts";

test("a normal path is kept, with its query and hash", () => {
  assert.equal(safeNext("/video/abc?song=2#reviews"), "/video/abc?song=2#reviews");
  assert.equal(safeNext("/"), "/");
});

test("anything that could leave the site falls back", () => {
  for (const value of [
    "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "/\r/evil.example",
    "/.//evil.example", "/x/..//evil.example", "https://evil.example", "javascript:alert(1)", "evil.example", " /evil", "",
  ]) {
    assert.equal(safeNext(value, "/playlists"), "/playlists", JSON.stringify(value));
  }
});

test("encoded forms stay paths on this site", () => {
  for (const value of ["/%5Cevil.example", "/%2F%2Fevil.example", "/%09/evil.example"]) {
    const next = safeNext(value);
    assert.equal(new URL(next, "https://site.example").origin, "https://site.example", value);
  }
});

test("a missing or repeated value falls back", () => {
  assert.equal(safeNext(undefined, "/playlists"), "/playlists");
  assert.equal(safeNext(null), "/");
  assert.equal(safeNext(["/a", "/b"], "/playlists"), "/playlists");
});

test("only listed people are admins", () => {
  assert.equal(isListedAdmin("aa-1, bb-2", "bb-2"), true);
  assert.equal(isListedAdmin("AA-1", "aa-1"), true);
  assert.equal(isListedAdmin("aa-1,bb-2", "aa"), false);
});

test("without a list nobody is an admin", () => {
  for (const list of [undefined, "", " ", ","]) {
    assert.equal(isListedAdmin(list, "aa-1"), false);
    assert.equal(isListedAdmin(list, ""), false);
  }
});

test("only turning back at Google counts as cancelling", () => {
  const read = (query) => returnedSignInError(new URLSearchParams(query));
  assert.equal(read("error=access_denied&error_description=Some+text").isCancelled, true);
  assert.equal(read("error=access_denied&error_code=signup_disabled").isCancelled, false);
  assert.equal(read("error=server_error&error_code=unexpected_failure").isCancelled, false);
  assert.equal(read("").isCancelled, false);
});

test("only short error names reach the log", () => {
  const { error, code } = returnedSignInError(new URLSearchParams({ error: "server_error", error_code: "a\nfake line user@example.com" }));
  assert.equal(error, "server_error");
  assert.equal(code, "unreadable");
  assert.equal(exchangeErrorCode({ code: "bad_code_verifier", name: "AuthApiError" }), "bad_code_verifier");
  assert.equal(exchangeErrorCode({ name: "AuthRetryableFetchError" }), "AuthRetryableFetchError");
});
