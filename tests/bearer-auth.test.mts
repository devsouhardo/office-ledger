import assert from "node:assert/strict";
import test from "node:test";
import { parseBearerHeader } from "../src/lib/supabase/auth-user.ts";
import { validateAuthenticatedMutation } from "../src/server/services/request-security.ts";

const SITE_URL = "https://ledger.example";

function request(headers: Record<string, string>) {
  return {
    url: `${SITE_URL}/api/attendance`,
    headers: new Headers(headers),
  };
}

/* ── parseBearerHeader — the mobile app's whole auth transport ──────────── */

test("a well-formed bearer header yields its token", () => {
  assert.equal(parseBearerHeader("Bearer abc.def.ghi"), "abc.def.ghi");
  // Scheme is case-insensitive per RFC 7235.
  assert.equal(parseBearerHeader("bearer abc.def.ghi"), "abc.def.ghi");
});

test("non-bearer and empty authorization values yield null", () => {
  assert.equal(parseBearerHeader(null), null);
  assert.equal(parseBearerHeader(undefined), null);
  assert.equal(parseBearerHeader(""), null);
  assert.equal(parseBearerHeader("Basic dXNlcjpwYXNz"), null);
  // "Bearer" with nothing after it must not become an empty-string token —
  // an empty token passed to getClaims would be a confusing 401, not a clean
  // "no bearer present".
  assert.equal(parseBearerHeader("Bearer "), null);
  assert.equal(parseBearerHeader("Bearer"), null);
});

test("the cron secret shape is untouched by bearer parsing", () => {
  // The two cron routes compare the WHOLE header against `Bearer $SECRET`.
  // parseBearerHeader extracting the secret is fine — but it must never mangle
  // the token in a way that would make a cron secret parse differently.
  assert.equal(parseBearerHeader("Bearer my-cron-secret"), "my-cron-secret");
});

/* ── validateAuthenticatedMutation — the attendance transport gate ──────── */

test("a bearer-authenticated mutation passes without any Origin header", () => {
  // This is the mobile app's exact shape: JSON body, Authorization, no Origin,
  // no Fetch Metadata. Requiring same-origin here would 403 every native
  // check-in — the reason the plain check cannot be used on shared endpoints.
  assert.deepEqual(
    validateAuthenticatedMutation(
      request({
        "content-type": "application/json",
        authorization: "Bearer abc.def.ghi",
      }),
    ),
    { ok: true },
  );
});

test("a cookie-shaped mutation still requires same-origin", () => {
  // No bearer → this is the browser case, and a cross-site POST with cookies
  // is exactly the CSRF this gate exists to stop.
  const result = validateAuthenticatedMutation(
    request({
      "content-type": "application/json",
      origin: "https://evil.example",
    }),
    SITE_URL,
  );
  assert.equal(result.ok, false);

  // And the legitimate web client still passes.
  assert.deepEqual(
    validateAuthenticatedMutation(
      request({
        "content-type": "application/json",
        origin: SITE_URL,
        "sec-fetch-site": "same-origin",
      }),
      SITE_URL,
    ),
    { ok: true },
  );
});

test("a non-bearer authorization scheme does not unlock the bypass", () => {
  const result = validateAuthenticatedMutation(
    request({
      "content-type": "application/json",
      authorization: "Basic dXNlcjpwYXNz",
      origin: "https://evil.example",
    }),
    SITE_URL,
  );
  assert.equal(result.ok, false, "only the Bearer scheme is CSRF-immune");
});
