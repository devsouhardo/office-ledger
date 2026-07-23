import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizedText,
  isUuid,
  safeEqual,
  createPurgeToken,
  validatePurgeToken,
  hashPurgeToken,
  PURGE_CONFIRM_TTL_SECONDS,
} from "../src/server/services/purge-token.ts";

const TEST_ACCESS_KEY = "test-secret-key-for-purge-token-hmac";
const TEST_ORG_ID = "b0000000-0000-4000-8000-000000000001";

// ─── normalizedText ──────────────────────────────────────────

test("normalizedText trims whitespace from strings", () => {
  assert.equal(normalizedText("  hello  "), "hello");
});

test("normalizedText returns empty string for non-string values", () => {
  assert.equal(normalizedText(null), "");
  assert.equal(normalizedText(undefined), "");
  assert.equal(normalizedText(123), "");
  assert.equal(normalizedText({}), "");
});

test("normalizedText returns empty string for empty string", () => {
  assert.equal(normalizedText(""), "");
});

// ─── isUuid ──────────────────────────────────────────────────

test("isUuid accepts valid v4 UUID", () => {
  assert.equal(isUuid("b0000000-0000-4000-8000-000000000001"), true);
});

test("isUuid accepts valid v1 UUID", () => {
  assert.equal(isUuid("550e8400-e29b-41d4-a716-446655440000"), true);
});

test("isUuid rejects invalid format", () => {
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid(""), false);
  assert.equal(isUuid("b0000000-0000-0000-8000-000000000001"), false); // version 0
  assert.equal(isUuid("b0000000-0000-6000-8000-000000000001"), false); // version 6
});

test("isUuid rejects non-string values", () => {
  assert.equal(isUuid(null), false);
  assert.equal(isUuid(undefined), false);
  assert.equal(isUuid(123), false);
});

// ─── safeEqual ───────────────────────────────────────────────

test("safeEqual returns true for matching strings", () => {
  assert.equal(safeEqual("abc123", "abc123"), true);
});

test("safeEqual returns false for different strings", () => {
  assert.equal(safeEqual("abc123", "abc124"), false);
});

test("safeEqual returns false for different lengths", () => {
  assert.equal(safeEqual("abc", "abc123"), false);
});

// ─── createPurgeToken ────────────────────────────────────────

test("createPurgeToken returns token and expiresAt", () => {
  const before = Date.now();
  const { token, expiresAt } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const after = Date.now();

  assert.equal(typeof token, "string");
  assert.equal(typeof expiresAt, "number");
  assert.ok(expiresAt >= before + PURGE_CONFIRM_TTL_SECONDS * 1000);
  assert.ok(expiresAt <= after + PURGE_CONFIRM_TTL_SECONDS * 1000);
});

test("createPurgeToken token has expected format (expiresAt.signature)", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const parts = token.split(".");
  assert.equal(parts.length, 2);
  assert.ok(Number.isFinite(Number(parts[0])));
  assert.ok(parts[1].length > 0);
});

test("createPurgeToken is deterministic for same inputs within a millisecond", () => {
  const token1 = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY, 300);
  const token2 = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY, 300);
  // Same token if created in the same millisecond
  assert.equal(token1.token, token2.token);
});

test("createPurgeToken produces different tokens for different org IDs", () => {
  const t1 = createPurgeToken("00000000-0000-4000-8000-000000000001", TEST_ACCESS_KEY);
  const t2 = createPurgeToken("00000000-0000-4000-8000-000000000002", TEST_ACCESS_KEY);
  assert.notEqual(t1.token, t2.token);
});

test("createPurgeToken produces different tokens for different keys", () => {
  const t1 = createPurgeToken(TEST_ORG_ID, "key-a");
  const t2 = createPurgeToken(TEST_ORG_ID, "key-b");
  assert.notEqual(t1.token, t2.token);
});

test("createPurgeToken respects custom TTL", () => {
  const before = Date.now();
  const { expiresAt } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY, 60);
  assert.ok(expiresAt >= before + 60 * 1000);
  assert.ok(expiresAt <= before + 61 * 1000);
});

// ─── validatePurgeToken ──────────────────────────────────────

test("validatePurgeToken accepts valid token", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const result = validatePurgeToken(token, TEST_ORG_ID, TEST_ACCESS_KEY);
  assert.equal(result.valid, true);
  assert.equal(result.expired, false);
  assert.equal(result.error, null);
});

test("validatePurgeToken rejects expired token", () => {
  // Create token with 0-second TTL so it expires immediately
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY, 0);
  // Wait a tick to ensure expiry
  const result = validatePurgeToken(token, TEST_ORG_ID, TEST_ACCESS_KEY);
  assert.equal(result.valid, false);
  assert.equal(result.expired, true);
  assert.ok(result.error?.includes("expired"));
});

test("validatePurgeToken rejects token with wrong org ID", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const result = validatePurgeToken(token, "00000000-0000-4000-8000-999999999999", TEST_ACCESS_KEY);
  assert.equal(result.valid, false);
  assert.equal(result.expired, false);
  assert.ok(result.error?.includes("Invalid"));
});

test("validatePurgeToken rejects token with wrong key", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const result = validatePurgeToken(token, TEST_ORG_ID, "wrong-key");
  assert.equal(result.valid, false);
  assert.equal(result.expired, false);
  assert.ok(result.error?.includes("Invalid"));
});

test("validatePurgeToken rejects malformed token", () => {
  assert.equal(validatePurgeToken("not-a-token", TEST_ORG_ID, TEST_ACCESS_KEY).valid, false);
  assert.equal(validatePurgeToken("", TEST_ORG_ID, TEST_ACCESS_KEY).valid, false);
  assert.equal(validatePurgeToken("12345.", TEST_ORG_ID, TEST_ACCESS_KEY).valid, false);
});

test("validatePurgeToken rejects token with tampered signature", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const [expires, sig] = token.split(".");
  const tampered = `${expires}.${sig.slice(0, -2)}xx`;
  const result = validatePurgeToken(tampered, TEST_ORG_ID, TEST_ACCESS_KEY);
  assert.equal(result.valid, false);
  assert.equal(result.expired, false);
});

// ─── hashPurgeToken ──────────────────────────────────────────

test("hashPurgeToken returns a hex string", () => {
  const hash = hashPurgeToken("some-token", TEST_ACCESS_KEY);
  assert.equal(typeof hash, "string");
  assert.ok(/^[0-9a-f]{64}$/.test(hash)); // SHA-256 = 64 hex chars
});

test("hashPurgeToken is deterministic", () => {
  const h1 = hashPurgeToken("token-abc", TEST_ACCESS_KEY);
  const h2 = hashPurgeToken("token-abc", TEST_ACCESS_KEY);
  assert.equal(h1, h2);
});

test("hashPurgeToken differs for different inputs", () => {
  const h1 = hashPurgeToken("token-a", TEST_ACCESS_KEY);
  const h2 = hashPurgeToken("token-b", TEST_ACCESS_KEY);
  assert.notEqual(h1, h2);
});

test("hashPurgeToken differs for different keys", () => {
  const h1 = hashPurgeToken("token-abc", "key-a");
  const h2 = hashPurgeToken("token-abc", "key-b");
  assert.notEqual(h1, h2);
});

// ─── PURGE_CONFIRM_TTL_SECONDS ──────────────────────────────

test("PURGE_CONFIRM_TTL_SECONDS is 300 (5 minutes)", () => {
  assert.equal(PURGE_CONFIRM_TTL_SECONDS, 300);
});

// ─── TC-3 / TC-4 coverage notes ──────────────────────────────
// TC-4 expiry is covered by "validatePurgeToken rejects expired token" above.
// TC-3 replay is enforced via used_purge_tokens unique token_hash at execute time;
// hash determinism below locks the hash key used for that PK.

test("TC-3: hashPurgeToken is stable so used_purge_tokens PK can reject replays", () => {
  const { token } = createPurgeToken(TEST_ORG_ID, TEST_ACCESS_KEY);
  const h1 = hashPurgeToken(token, TEST_ACCESS_KEY);
  const h2 = hashPurgeToken(token, TEST_ACCESS_KEY);
  assert.equal(h1, h2);
});
