// Fixed-window request counter for the handful of abuse-sensitive routes (authentication,
// registration, and invite preview/join). Not a general middleware -- call it from the
// handler with whatever opaque key identifies the caller.
//
// ponytail: per-process Map, so a multi-instance deploy gives an attacker one budget per
// instance. That is still a hard cap where there was none; move to a `rate_limits` table or
// Redis only if a genuinely global limit is ever needed.

type Window = { count: number; resetAt: number };

const MAX_ENTRIES = 10_000;
const windows = new Map<string, Window>();

export function clearRateLimits() {
  windows.clear();
}

/**
 * Counts one hit against `key`. Returns whether the caller is still under `limit` for the
 * current `windowMs`, plus how long until the window rolls over.
 */
export function hitRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const current = windows.get(key);

  if (!current || now >= current.resetAt) {
    // Crude bound so a long-lived process can't grow the map without limit.
    if (windows.size >= MAX_ENTRIES) windows.clear();
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return { allowed: false, retryAfterSeconds: Math.ceil((current.resetAt - now) / 1000) };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
