import assert from "node:assert/strict";
import test from "node:test";
import { tenureBreakdown } from "../src/server/services/supabase-domain.ts";

test("exact 2-year anniversary is 24 months, 0 days — not calendar-drifted by 30-day months", () => {
  const result = tenureBreakdown("2024-07-24", new Date("2026-07-24T00:00:00Z"));
  assert.equal(result.months, 24);
  assert.equal(result.days, 0);
  assert.equal(result.totalDays, 730);
});

test("joined the 31st, current month only has 30 days — clamps instead of throwing", () => {
  const result = tenureBreakdown("2024-01-31", new Date("2024-04-30T00:00:00Z"));
  assert.equal(result.months, 2);
  assert.equal(result.days, 30);
});

test("same-day join is 0 months, 0 days", () => {
  const result = tenureBreakdown("2024-07-24", new Date("2024-07-24T12:00:00Z"));
  assert.equal(result.months, 0);
  assert.equal(result.days, 0);
  assert.equal(result.totalDays, 0);
});
