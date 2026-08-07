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
  // Off Vercel nothing legitimate writes this header — production is Traefik,
  // which does not strip an inbound copy — so a client-supplied value must not
  // be able to jump the queue and name its own IP for the check-in gate.
  delete process.env.VERCEL;
  const resolved = resolveRequestIp(
    request({ "x-vercel-forwarded-for": OFFICE, "x-forwarded-for": HOME }),
  );
  assert.equal(resolved.ip, HOME, "forged Vercel header must be ignored off Vercel");
});

test("on Vercel the edge-stamped header is trusted", () => {
  // Vercel's edge discards any inbound copy and stamps its own, so on Vercel
  // (VERCEL=1 in every deployment) the first entry is the real peer.
  process.env.VERCEL = "1";
  try {
    const resolved = resolveRequestIp(
      request({ "x-vercel-forwarded-for": OFFICE, "x-forwarded-for": HOME }),
    );
    assert.equal(resolved.ip, OFFICE);
    assert.equal(resolved.source, "x-vercel-forwarded-for");
  } finally {
    delete process.env.VERCEL;
  }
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
