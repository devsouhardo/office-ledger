import assert from "node:assert/strict";
import test from "node:test";
import { meetingTimeError } from "../src/server/services/supabase-domain.ts";

test("end time before start time is rejected", () => {
  assert.notEqual(meetingTimeError("2026-12-31", "18:00", "09:00"), null);
});

test("malformed time is rejected", () => {
  assert.notEqual(meetingTimeError("2026-12-31", "25:99", "09:00"), null);
});

test("a non-calendar date is rejected", () => {
  assert.notEqual(meetingTimeError("31/12/2026", "09:00", "18:00"), null);
});

test("a valid meeting is accepted", () => {
  assert.equal(meetingTimeError("2026-12-31", "09:00", "18:00"), null);
});
