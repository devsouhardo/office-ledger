import assert from "node:assert/strict";
import test from "node:test";
import { scrubAuditPayload } from "../src/server/services/supabase-domain.ts";

const COMPLAINT_ROW = {
  id: "c1",
  status: "resolved",
  is_anonymous: true,
  created_by_membership_id: "m-reporter",
  resolution_note: "handled",
};

test("a complaint payload never carries the reporter membership id", () => {
  const scrubbed = scrubAuditPayload("complaint", COMPLAINT_ROW) as Record<string, unknown>;
  assert.equal("created_by_membership_id" in scrubbed, false);
  assert.equal(scrubbed.status, "resolved");
  assert.equal(scrubbed.resolution_note, "handled");
});

test("a non-anonymous complaint is scrubbed too — the flag is not trusted", () => {
  const scrubbed = scrubAuditPayload("complaint", {
    ...COMPLAINT_ROW,
    is_anonymous: false,
  }) as Record<string, unknown>;
  assert.equal("created_by_membership_id" in scrubbed, false);
});

test("other target types pass through untouched", () => {
  const task = { id: "t1", assigned_to_membership_id: "m1", created_by_membership_id: "m2" };
  assert.equal(scrubAuditPayload("task", task), task);
});

test("null and non-object payloads survive", () => {
  assert.equal(scrubAuditPayload("complaint", null), null);
  assert.equal(scrubAuditPayload("complaint", undefined), undefined);
  assert.equal(scrubAuditPayload(null, COMPLAINT_ROW), COMPLAINT_ROW);
});
