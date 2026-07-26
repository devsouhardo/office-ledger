// tests/purge-organization-rules.test.mts

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  type MembershipRef,
  resolveActiveMembershipAfterOrgPurge,
  shouldQueueAuthUserCleanup,
} from "../src/server/services/purge-organization-rules.ts";

const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEM_A = "11111111-1111-4111-8111-111111111111";
const MEM_B = "22222222-2222-4222-8222-222222222222";

function membership(
  id: string,
  organizationId: string,
  status: MembershipRef["status"],
  createdAt: string,
): MembershipRef {
  return { id, organizationId, status, createdAt };
}

// ─── Bug 1: active_membership_id reassignment ────────────────

test("Bug 1: multi-org user gets active_membership_id reassigned to Org B", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "active", "2026-02-01T00:00:00.000Z"),
  ];

  const next = resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_A);
  assert.equal(next, MEM_B);
});

test("Bug 1: picks newest other-org active/pending membership", () => {
  const older = "33333333-3333-4333-8333-333333333333";
  const newer = MEM_B;
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(older, ORG_B, "active", "2026-01-15T00:00:00.000Z"),
    membership(newer, ORG_B, "pending", "2026-03-01T00:00:00.000Z"),
  ];

  assert.equal(resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_A), newer);
});

test("Bug 1: single-org user gets active_membership_id nullified", () => {
  const memberships = [membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z")];
  assert.equal(resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_A), null);
});

test("Bug 1: leaves active_membership_id unchanged when already on another org", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "active", "2026-02-01T00:00:00.000Z"),
  ];
  assert.equal(resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_B), MEM_B);
});

test("Bug 1 SQL regression: purge_organization uses correlated fallback subquery", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250005_purge_audit_append_only_bypass.sql"),
    "utf8",
  );
  assert.match(sql, /set active_membership_id = \(/);
  assert.match(sql, /organization_id != p_org_id/);
  assert.match(sql, /m\.status in \('active', 'pending'\)/);
  assert.match(sql, /order by m\.created_at desc/);
});

// ─── Bug 3: created_by CASCADE must not wipe other orgs ──────

test("Bug 3 / TC-9: shouldSkipAuthDeleteDueToCreatedOrgs when user owns surviving orgs", async () => {
  const { shouldSkipAuthDeleteDueToCreatedOrgs } = await import(
    "../src/server/services/purge-organization-rules.ts"
  );
  assert.equal(shouldSkipAuthDeleteDueToCreatedOrgs(["org-b"]), true);
  assert.equal(shouldSkipAuthDeleteDueToCreatedOrgs([]), false);
});

test("Bug 3 SQL regression: organizations.created_by_user_id uses ON DELETE SET NULL", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250006_organizations_created_by_set_null.sql"),
    "utf8",
  );
  assert.match(sql, /alter column created_by_user_id drop not null/i);
  assert.match(sql, /on delete set null/i);
  assert.doesNotMatch(sql, /on delete cascade/i);
});

// ─── Bug 4: deactivated/rejected memberships protect auth users ─

test("Bug 4 / TC-10: deactivated membership in Org B does not queue auth cleanup", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "deactivated", "2026-02-01T00:00:00.000Z"),
  ];
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), false);
});

test("Bug 4 / TC-10: rejected membership in Org B does not queue auth cleanup", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "rejected", "2026-02-01T00:00:00.000Z"),
  ];
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), false);
});

test("Bug 4: single-org user is still queued for auth cleanup", () => {
  const memberships = [membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z")];
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), true);
});

test("Bug 4: multi-org active user is not queued", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "active", "2026-02-01T00:00:00.000Z"),
  ];
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), false);
});

test("Bug 4 SQL regression: outbox filter includes deactivated and rejected", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250007_purge_protect_inactive_memberships.sql"),
    "utf8",
  );
  assert.match(sql, /m2\.status in \('active', 'pending', 'rejected', 'deactivated'\)/);
});

// ─── Happy path / edge guards ────────────────────────────────

test("TC-1: single-org user is queued and active membership nullified", () => {
  const memberships = [membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z")];
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), true);
  assert.equal(resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_A), null);
});

test("TC-2: multi-org user keeps Org B membership and is not queued", () => {
  const memberships = [
    membership(MEM_A, ORG_A, "active", "2026-01-01T00:00:00.000Z"),
    membership(MEM_B, ORG_B, "active", "2026-02-01T00:00:00.000Z"),
  ];
  assert.equal(resolveActiveMembershipAfterOrgPurge(memberships, ORG_A, MEM_A), MEM_B);
  assert.equal(shouldQueueAuthUserCleanup(memberships, ORG_A), false);
});

test("TC-12: deleted platform_status blocks purge", async () => {
  const { purgePlatformStatusError } = await import(
    "../src/server/services/purge-organization-rules.ts"
  );
  assert.equal(purgePlatformStatusError("deleted"), "Organization is already deleted.");
});

test("TC-13: purging platform_status blocks concurrent purge", async () => {
  const { purgePlatformStatusError } = await import(
    "../src/server/services/purge-organization-rules.ts"
  );
  assert.equal(purgePlatformStatusError("purging"), "Organization is already being purged.");
  assert.equal(purgePlatformStatusError("active"), null);
  assert.equal(purgePlatformStatusError("suspended"), null);
});

test("TC-6 SQL: audit_logs anonymization nulls org/actor/payloads", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250007_purge_protect_inactive_memberships.sql"),
    "utf8",
  );
  assert.match(sql, /update audit_logs/);
  assert.match(sql, /organization_id = null/);
  assert.match(sql, /actor_membership_id = null/);
  assert.match(sql, /actor_user_id = null/);
  assert.match(sql, /before_payload = null/);
  assert.match(sql, /after_payload = null/);
});

test("TC-7 SQL: email_events anonymization rewrite", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250007_purge_protect_inactive_memberships.sql"),
    "utf8",
  );
  assert.match(sql, /update email_events/);
  assert.match(sql, /anonymized-.*@deleted-org\.local/);
  assert.match(sql, /subject = 'Anonymized'/);
});

test("SQL regression: purge_organization blocks deleted orgs", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const sql = readFileSync(
    join(root, "supabase/migrations/202606250008_purge_block_deleted_status.sql"),
    "utf8",
  );
  assert.match(sql, /v_org_platform_status = 'deleted'/);
  assert.match(sql, /Organization is already deleted\./);
});
