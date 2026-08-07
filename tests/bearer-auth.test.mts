import assert from "node:assert/strict";
import test from "node:test";
import { parseBearerHeader } from "../src/lib/supabase/auth-user.ts";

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
