import assert from "node:assert/strict";
import test from "node:test";
import { dateRangeError } from "../src/server/services/supabase-domain.ts";

test("a badly formatted date is rejected", () => {
  assert.ok(dateRangeError("2026/01/02", "2026-01-10"));
  assert.ok(dateRangeError("2026-01-02", "not-a-date"));
});

test("a reversed range is rejected", () => {
  assert.ok(dateRangeError("2026-01-10", "2026-01-02"));
});

test("a 400-year span is rejected", () => {
  // The #127 report: startDate=1900-01-01&endDate=2999-12-31 fires whole-location
  // RPCs over ~400k days and can pin shared Postgres platform-wide.
  assert.ok(dateRangeError("1900-01-01", "2999-12-31"));
});

test("a normal one-month range is accepted", () => {
  assert.equal(dateRangeError("2026-01-01", "2026-01-31"), null);
});

test("exactly 366 days is accepted, 367 is rejected", () => {
  assert.equal(dateRangeError("2026-01-01", "2027-01-01"), null);
  assert.ok(dateRangeError("2026-01-01", "2027-01-02"));
});
