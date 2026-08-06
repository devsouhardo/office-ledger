import assert from "node:assert/strict";
import test from "node:test";
import { validateSameOriginJsonRequest } from "../src/server/services/request-security.ts";

const SITE_URL = "https://ledger.example";

function request(headers: Record<string, string>) {
  return {
    url: `${SITE_URL}/api/auth/sync-session`,
    headers: new Headers(headers),
  };
}

test("sync-session security accepts same-origin JSON with a charset", () => {
  assert.deepEqual(
    validateSameOriginJsonRequest(
      request({
        "content-type": "application/json; charset=UTF-8",
        origin: SITE_URL,
        "sec-fetch-site": "same-origin",
      }),
      SITE_URL,
    ),
    { ok: true },
  );
});

test("sync-session security rejects simple cross-site content types", () => {
  const result = validateSameOriginJsonRequest(
    request({ "content-type": "text/plain", origin: SITE_URL }),
    SITE_URL,
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 415);
});

test("sync-session security rejects cross-site Fetch Metadata", () => {
  const result = validateSameOriginJsonRequest(
    request({
      "content-type": "application/json",
      origin: SITE_URL,
      "sec-fetch-site": "cross-site",
    }),
    SITE_URL,
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});

test("sync-session security rejects same-site sibling origins", () => {
  const result = validateSameOriginJsonRequest(
    request({
      "content-type": "application/json",
      origin: "https://attacker.ledger.example",
      "sec-fetch-site": "same-site",
    }),
    SITE_URL,
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});

test("sync-session security accepts a same-origin Referer fallback", () => {
  assert.deepEqual(
    validateSameOriginJsonRequest(
      request({
        "content-type": "application/json",
        referer: `${SITE_URL}/login`,
      }),
      SITE_URL,
    ),
    { ok: true },
  );
});

test("sync-session security fails closed without browser source headers", () => {
  const result = validateSameOriginJsonRequest(
    request({ "content-type": "application/json" }),
    SITE_URL,
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});
