import assert from "node:assert/strict";
import test from "node:test";
import { clearRateLimits, hitRateLimit } from "../src/server/services/rate-limit.ts";

test("a key is allowed up to the limit, then blocked for the rest of the window", () => {
  clearRateLimits();
  for (let i = 0; i < 3; i += 1) {
    assert.equal(hitRateLimit("k", 3, 60_000).allowed, true, `hit ${i + 1} should pass`);
  }

  const blocked = hitRateLimit("k", 3, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0 && blocked.retryAfterSeconds <= 60);

  // Still blocked -- a rejected hit must not reset or extend the window.
  assert.equal(hitRateLimit("k", 3, 60_000).allowed, false);
});

test("keys are independent", () => {
  clearRateLimits();
  assert.equal(hitRateLimit("a", 1, 60_000).allowed, true);
  assert.equal(hitRateLimit("a", 1, 60_000).allowed, false);
  assert.equal(hitRateLimit("b", 1, 60_000).allowed, true);
});

test("the window rolls over", async () => {
  clearRateLimits();
  assert.equal(hitRateLimit("k", 1, 20).allowed, true);
  assert.equal(hitRateLimit("k", 1, 20).allowed, false);

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hitRateLimit("k", 1, 20).allowed, true, "window should have rolled over");
});
