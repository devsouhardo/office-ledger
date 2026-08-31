import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const service = readFileSync(join(process.cwd(), "src/server/services/superadmin.ts"), "utf8");

test("superadmin overview uses exact head counts instead of capped row lengths", () => {
  const overview = service
    .split("export async function handleSuperadminOverview")[1]
    ?.split("export async function handleSuperadminOrganizations")[0];
  assert.ok(overview, "overview handler should remain identifiable");
  assert.ok(
    (overview.match(/count: "exact", head: true/g) ?? []).length >= 6,
    "all scalar overview metrics should use exact head counts",
  );
  assert.match(overview, /users: users\.count \?\? 0/);
  assert.match(overview, /superadmins: superadmins\.count \?\? 0/);
  assert.doesNotMatch(overview, /\.data\?\.length/);
});

test("billing-status pagination uses the bounded computed-filter scanner", () => {
  const organizations = service.split("export async function handleSuperadminOrganizations")[1];
  assert.ok(organizations, "organizations handler should remain identifiable");
  assert.match(organizations, /filterPostgrestPage<AnyRecord>/);
  assert.match(organizations, /pageSize: SUPERADMIN_FILTER_SCAN_PAGE_SIZE/);
});

test("Bug 3 wiring: consolidated membership fetch with one paginated load", () => {
  const slice = service
    .split("export async function handleSuperadminOrganizationMembers")[1]
    ?.split("export async function handleSuperadminOrganizationMemberDetail")[0];
  assert.ok(slice, "handleSuperadminOrganizationMembers should remain identifiable");

  assert.equal(
    (slice.match(/from\("memberships"\)/g) ?? []).length,
    2,
    "should have exactly 2 memberships fetches: consolidated facts and paginated member list",
  );

  assert.match(
    slice,
    /loadAllPostgrestRows<AnyRecord>\(/,
    "must use paginated loader for facts fetch to handle large memberships",
  );

  assert.doesNotMatch(
    slice,
    /select\("user_id"\)/,
    "should not have redundant select-only fetch (Bug 3 removed it)",
  );

  assert.match(
    slice,
    /\.select\("status, user_id"\)[\s\S]{0,200}?\.order\("id", \{ ascending: true \}\)/,
    "membership facts fetch must have stable sort anchored to its query, not the paged member list",
  );
});

test("Bug 4 wiring: countByOrg uses paginated query with GROUP BY equivalent", () => {
  const slice = service
    .split("async function countByOrg")[1]
    ?.split("async function subscriptionsByOrg")[0];
  assert.ok(slice, "countByOrg function should remain identifiable");
  assert.match(
    slice,
    /\.in\("organization_id", organizationIds\)/,
    "batch path should use .in() to match multiple orgs",
  );
  assert.match(
    slice,
    /select\("organization_id"\)/,
    "batch scan must select organization_id field",
  );
  assert.doesNotMatch(slice, /Promise\.all/);
  assert.match(slice, /loadAllPostgrestRows<AnyRecord>\(/);
  assert.match(slice, /countRowsByOrganization\(rows, organizationIds\)/);
});

test("Bug 6 wiring: rollback db() call is awaited", () => {
  const slice = service
    .split("export async function handleSuperadminOrganizationMemberUpdate")[1]
    ?.split("export async function handleSuperadminOrganizationAction")[0];
  assert.ok(slice, "handleSuperadminOrganizationMemberUpdate should remain identifiable");
  // Rollback must be awaited: if db() returns as any, dropping the await makes
  // the entire expression evaluate without waiting for the Promise.
  assert.match(
    slice,
    /await db\(\)\s*\.from\("app_users"\)\s*\.update\({[\s\S]{0,100}?full_name:/,
    "rollback db() call must be awaited before the chain continues",
  );
});
