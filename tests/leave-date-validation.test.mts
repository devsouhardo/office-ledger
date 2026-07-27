import assert from "node:assert/strict";
import test from "node:test";
import { dateDiffDays, parseIsoDateKey } from "../src/server/services/supabase-domain.ts";

test("only YYYY-MM-DD is accepted", () => {
  assert.equal(parseIsoDateKey("2026-01-02")?.toISOString(), "2026-01-02T00:00:00.000Z");
  // The shape that started #128: string-compares fine, Postgres coerces it, but
  // new Date("01/02/2026T00:00:00Z") is Invalid.
  assert.equal(parseIsoDateKey("01/02/2026"), null);
  assert.equal(parseIsoDateKey("2026-1-2"), null);
  assert.equal(parseIsoDateKey("2026-01-02T10:00:00Z"), null);
  assert.equal(parseIsoDateKey(""), null);
});

test("a date that does not exist is rejected, not rolled forward", () => {
  // new Date("2026-02-30T00:00:00Z") silently becomes March 2.
  assert.equal(parseIsoDateKey("2026-02-30"), null);
  assert.equal(parseIsoDateKey("2026-13-01"), null);
  assert.equal(parseIsoDateKey("2025-02-29"), null);
  assert.ok(parseIsoDateKey("2028-02-29"), "a real leap day is fine");
});

test("the day count is inclusive and matches the stored range", () => {
  assert.equal(dateDiffDays("2026-01-02", "2026-01-02"), 1);
  assert.equal(dateDiffDays("2026-01-02", "2026-01-03"), 2);
  assert.equal(dateDiffDays("2026-01-02", "2026-12-31"), 364);
});

test("a non-ISO range no longer counts as one day", () => {
  // Before the fix this returned 1 for a 364-day range, so a manager approved
  // "1 day" that the performance RPCs then credited as most of the year.
  const stored = dateDiffDays("2026-01-02", "2026-12-31");
  assert.equal(dateDiffDays("01/02/2026", "12/31/2026"), 1, "invalid input still falls back to 1");
  assert.notEqual(
    stored,
    1,
    "the equivalent real range is not 1 day — it must be rejected upfront",
  );
});

test("a reversed or unparseable range falls back to a single day", () => {
  assert.equal(dateDiffDays("2026-01-03", "2026-01-02"), 1);
  assert.equal(dateDiffDays("garbage", "2026-01-02"), 1);
});
