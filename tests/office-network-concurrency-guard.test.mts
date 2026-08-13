import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(
  join(root, "supabase/migrations/202608130003_office_network_last_active_guard.sql"),
  "utf8",
);
const service = readFileSync(join(root, "src/server/services/office-network.ts"), "utf8");

test("Issue #139: guarded network removal locks before checking and writing", () => {
  const functionStart = migration.indexOf("update_office_network_with_active_guard");
  const lock = migration.indexOf("pg_advisory_xact_lock", functionStart);
  const count = migration.indexOf("select count(*)", lock);
  const update = migration.indexOf("update public.location_allowed_networks", count);

  assert.ok(functionStart >= 0);
  assert.ok(lock > functionStart);
  assert.ok(count > lock);
  assert.ok(update > count);
  assert.match(migration.slice(count, update), /v_active_count <= 1/);
});

test("Issue #139: policy enable uses the same location lock before its active-network check", () => {
  const functionStart = migration.indexOf("enable_office_network_policy_with_active_guard");
  const lock = migration.indexOf("pg_advisory_xact_lock", functionStart);
  const activeCheck = migration.indexOf("if not exists", lock);
  const update = migration.indexOf("update public.locations", activeCheck);

  assert.ok(functionStart >= 0);
  assert.ok(lock > functionStart);
  assert.ok(activeCheck > lock);
  assert.ok(update > activeCheck);
  assert.equal(migration.match(/hashtext\('office-network-location'\)/g)?.length, 2);
});

test("Issue #139: all three shrinking/enabling service paths use guarded RPCs", () => {
  assert.equal(service.match(/rpc\("update_office_network_with_active_guard"/g)?.length, 2);
  assert.equal(service.match(/rpc\("enable_office_network_policy_with_active_guard"/g)?.length, 1);
  assert.doesNotMatch(service, /preventLastActiveNetworkRemoval/);
});
