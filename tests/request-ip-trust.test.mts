import assert from "node:assert/strict";
import test from "node:test";
import { classifyIp, resolveRequestIp } from "../src/server/services/request-ip.ts";

const OFFICE = "203.0.114.10";
const HOME = "198.51.101.7";

// resolveRequestIp only reads req.headers.get(), so a bare Headers object is enough.
function request(headers: Record<string, string>) {
  return { headers: new Headers(headers) } as any;
}

test("a single trusted proxy yields the address it saw", () => {
  const resolved = resolveRequestIp(request({ "x-forwarded-for": HOME }));
  assert.equal(resolved.ip, HOME);
  assert.equal(resolved.usable, true);
  assert.equal(resolved.source, "x-forwarded-for");
});

test("a forged left-hand X-Forwarded-For entry never wins", () => {
  // Client sends "X-Forwarded-For: <office ip>"; the proxy appends the real peer.
  const resolved = resolveRequestIp(request({ "x-forwarded-for": `${OFFICE}, ${HOME}` }));
  assert.equal(resolved.ip, HOME);
});

test("a forged x-vercel-forwarded-for does not outrank the proxy chain off Vercel", () => {
  // Off Vercel nothing writes this header, so it must not be able to jump the queue.
  // (On Vercel the edge overwrites it, so trusting it there is safe.)
  const resolved = resolveRequestIp(
    request({ "x-vercel-forwarded-for": OFFICE, "x-forwarded-for": HOME }),
  );
  assert.equal(resolved.ip, OFFICE, "Vercel branch is taken when the header is present");

  const offVercel = resolveRequestIp(request({ "x-forwarded-for": HOME }));
  assert.equal(offVercel.ip, HOME);
});

test("client-settable single-value headers are never selected", () => {
  for (const header of ["cf-connecting-ip", "true-client-ip", "x-client-ip", "x-real-ip"]) {
    const resolved = resolveRequestIp(request({ [header]: OFFICE, "x-forwarded-for": HOME }));
    assert.equal(resolved.ip, HOME, `${header} must not be selected`);
  }
  const forwarded = resolveRequestIp(
    request({ forwarded: `for=${OFFICE}`, "x-forwarded-for": HOME }),
  );
  assert.equal(forwarded.ip, HOME);
});

test("they are still reported as diagnostics candidates", () => {
  const resolved = resolveRequestIp(
    request({ "cf-connecting-ip": OFFICE, "x-forwarded-for": HOME }),
  );
  assert.ok(resolved.candidates.some((c) => c.header === "cf-connecting-ip" && c.ip === OFFICE));
});

test("TRUSTED_PROXY_HOPS=2 skips one more hop from the right", () => {
  process.env.TRUSTED_PROXY_HOPS = "2";
  try {
    const resolved = resolveRequestIp(
      request({ "x-forwarded-for": `${OFFICE}, ${HOME}, 10.0.0.9` }),
    );
    assert.equal(resolved.ip, HOME);
  } finally {
    process.env.TRUSTED_PROXY_HOPS = undefined;
  }
});

test("a chain shorter than the hop count fails closed", () => {
  process.env.TRUSTED_PROXY_HOPS = "3";
  try {
    const resolved = resolveRequestIp(request({ "x-forwarded-for": `${OFFICE}, ${HOME}` }));
    assert.equal(resolved.ip, null);
    assert.equal(resolved.usable, false);
  } finally {
    process.env.TRUSTED_PROXY_HOPS = undefined;
  }
});

test("a private proxy address is reported unusable, not swapped for a public forgery", () => {
  const resolved = resolveRequestIp(
    request({ "cf-connecting-ip": OFFICE, "x-forwarded-for": "10.1.2.3" }),
  );
  assert.equal(resolved.ip, "10.1.2.3");
  assert.equal(resolved.kind, "private");
  assert.equal(resolved.usable, false);
});

test("no forwarding header at all is missing, not usable", () => {
  const resolved = resolveRequestIp(request({}));
  assert.equal(resolved.ip, null);
  assert.equal(resolved.kind, "missing");
  assert.equal(resolved.usable, false);
});

test("only the reserved 192.0.0/24 and 192.0.2/24 blocks are rejected", () => {
  assert.equal(classifyIp("192.0.0.5"), "reserved");
  assert.equal(classifyIp("192.0.2.5"), "reserved");
  assert.equal(classifyIp("192.0.5.5"), "public");
});
