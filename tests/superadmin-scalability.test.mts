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
