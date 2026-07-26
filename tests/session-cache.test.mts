import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { loadSessionShared } from "../src/lib/use-app-session.ts";

const SESSION = { user: { id: "u1" } };

const calls = { count: 0 };
globalThis.fetch = (async () => {
  calls.count++;
  return { ok: true, json: async () => SESSION };
}) as any;

// One test on purpose: the cache is module state, so the assertions are a sequence.
test("session loads are shared, cached, and revalidated", async () => {
  // AppShell and the page component mount the hook together — one request, not two.
  const [a, b] = await Promise.all([loadSessionShared(), loadSessionShared()]);
  assert.equal(calls.count, 1);
  assert.deepEqual(a, SESSION);
  assert.deepEqual(b, SESSION);

  // A later mount inside the freshness window skips the network entirely.
  await loadSessionShared();
  assert.equal(calls.count, 1);

  // An explicit refresh (session update, stale focus) always revalidates.
  await loadSessionShared({ force: true });
  assert.equal(calls.count, 2);

  // Past the freshness window a plain load revalidates again.
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    mock.timers.tick(31_000);
    await loadSessionShared();
    assert.equal(calls.count, 3);
  } finally {
    mock.timers.reset();
  }
});
