/**
 * seed-local.mjs
 *
 * Seeds the local Supabase database with test data.
 * Creates auth users via the Admin API, then inserts all related rows.
 *
 * Usage:
 *   pnpm tsx scripts/seed-local.mjs
 *
 * Prerequisites:
 *   - Local Supabase running (`supabase start`)
 *   - .env.local pointing to local Supabase
 */

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// --- Load .env.local ---
function loadEnv() {
  const raw = readFileSync(".env.local", "utf-8");
  const env = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i === -1) continue;
    const key = trimmed.slice(0, i).trim();
    let value = trimmed.slice(i + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

// This script deletes rows and auth users with the service-role key. .env.local normally
// points at the live cloud project, so without this guard the documented
// `pnpm tsx scripts/seed-local.mjs` seeds production and wipes real data.
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "host.docker.internal", "kong"]);
const isLocal = (() => {
  try {
    return LOCAL_HOSTS.has(new URL(SUPABASE_URL).hostname);
  } catch {
    return false;
  }
})();

if (!isLocal && !process.argv.includes("--yes-i-mean-production")) {
  console.error(`Refusing to seed: ${SUPABASE_URL} is not a local Supabase instance.`);
  console.error("Point .env.local at `supabase start` (http://127.0.0.1:54321) first.");
  console.error("If you really mean it, re-run with --yes-i-mean-production.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// --- Seed data ---
const TEST_PASSWORD = "testpass123";

const users = [
  {
    id: "a0000000-0000-4000-8000-000000000001",
    email: "john@testcorp.com",
    full_name: "John Owner",
    phone: "01711111111",
  },
  {
    id: "a0000000-0000-4000-8000-000000000002",
    email: "jane@testcorp.com",
    full_name: "Jane Employee",
    phone: "01722222222",
  },
];

const ORG_ID = "b0000000-0000-4000-8000-000000000001";
const LEGACY_ORG_ID = "b0000000-0000-0000-0000-000000000001";
const LEGACY_USER_IDS = [
  "a0000000-0000-0000-0000-000000000001",
  "a0000000-0000-0000-0000-000000000002",
];
const LOCATION_ID = "c0000000-0000-4000-8000-000000000001";
const JOHN_MEMBERSHIP_ID = "d0000000-0000-4000-8000-000000000001";
const JANE_MEMBERSHIP_ID = "d0000000-0000-4000-8000-000000000002";
const SUB_ID = "f0000000-0000-4000-8000-000000000001";
const ATTENDANCE_ID = "10000000-0000-4000-8000-000000000001";

const TABLES = [
  "app_users",
  "organizations",
  "locations",
  "memberships",
  "attendance_records",
  "leave_requests",
  "half_day_requests",
  "office_holidays",
  "holiday_change_requests",
  "tasks",
  "meetings",
  "announcements",
  "complaints",
  "record_corrections",
  "notifications",
  "audit_logs",
  "eod_summaries",
  "billing_plans",
  "organization_subscriptions",
];

function grantPermissions() {
  console.log("Ensuring database permissions for service_role and anon...");
  const grants = TABLES.flatMap((t) => [
    `GRANT SELECT, INSERT, UPDATE, DELETE ON public.${t} TO service_role;`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON public.${t} TO anon;`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon;`,
  ]);
  const sql = grants.join("\n");
  try {
    execSync(
      `docker exec supabase_db_office-ledger-app psql -U postgres -d postgres -c "${sql.replace(/"/g, '\\"')}"`,
      { stdio: "pipe" },
    );
    console.log("   Permissions granted\n");
  } catch (err) {
    console.error("   Failed to grant permissions:", err.stderr?.toString() || err.message);
    console.error("   You can grant manually via Studio SQL Editor:");
    console.error(
      `   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;`,
    );
    console.error(
      `   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon;`,
    );
    console.error(`   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;`);
    console.error(`   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon;\n`);
  }
}

async function seed() {
  console.log(`Seeding local Supabase at ${SUPABASE_URL}...\n`);

  grantPermissions();

  // Clear this seed's purge artifacts from prior runs. Scoped to the seed orgs: the
  // unscoped .neq() forms this replaces emptied both tables for every tenant.
  console.log("0/8  Clearing purge test tables...");
  const seedOrgIds = [ORG_ID, LEGACY_ORG_ID];
  await supabase.from("deletion_cleanup_tasks").delete().in("organization_id", seedOrgIds);
  await supabase.from("used_purge_tokens").delete().in("organization_id", seedOrgIds);
  console.log("   purge tables cleared");

  if (LEGACY_ORG_ID !== ORG_ID) {
    console.log("   Removing legacy seed IDs (non-v4 UUIDs)...");
    const { error: legacyOrgError } = await supabase
      .from("organizations")
      .delete()
      .eq("id", LEGACY_ORG_ID);
    if (legacyOrgError) {
      console.error("   legacy organizations:", legacyOrgError.message);
      process.exit(1);
    }
    for (const legacyUserId of LEGACY_USER_IDS) {
      await supabase.from("app_users").delete().eq("id", legacyUserId);
      const { error: authDeleteError } = await supabase.auth.admin.deleteUser(legacyUserId);
      if (authDeleteError && !authDeleteError.message.toLowerCase().includes("not found")) {
        console.error(`   legacy auth user ${legacyUserId}:`, authDeleteError.message);
        process.exit(1);
      }
    }
    console.log("   legacy seed rows removed (if they existed)\n");
  } else {
    console.log("");
  }

  // 1. Create auth users
  console.log("1/8  Creating auth users...");
  for (const u of users) {
    const { error } = await supabase.auth.admin.createUser({
      id: u.id,
      email: u.email,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
    if (error && !error.message.includes("already") && !error.message.includes("registered")) {
      console.error(`   Failed to create auth user ${u.email}:`, error.message);
      process.exit(1);
    }
    console.log(`   ${u.email} (${u.id})`);
  }

  // 2. Insert app_users
  console.log("2/8  Inserting app_users...");
  const { error: e1 } = await supabase.from("app_users").upsert(
    [
      {
        id: users[0].id,
        auth_user_id: users[0].id,
        full_name: users[0].full_name,
        email: users[0].email,
        phone: users[0].phone,
        system_role: null,
      },
      {
        id: users[1].id,
        auth_user_id: users[1].id,
        full_name: users[1].full_name,
        email: users[1].email,
        phone: users[1].phone,
        system_role: null,
      },
    ],
    { onConflict: "id" },
  );
  if (e1) {
    console.error("   app_users:", e1.message);
    process.exit(1);
  }
  console.log("   2 rows inserted");

  // 3. Insert organization
  console.log("3/8  Inserting organization...");
  const { error: e2 } = await supabase.from("organizations").upsert(
    {
      id: ORG_ID,
      name: "Test Corp",
      billing_email: "admin@testcorp.com",
      is_active: true,
      created_by_user_id: users[0].id,
      platform_status: "active",
    },
    { onConflict: "id" },
  );
  if (e2) {
    console.error("   organizations:", e2.message);
    process.exit(1);
  }
  console.log("   Test Corp");

  // 4. Insert location
  console.log("4/8  Inserting location...");
  const { error: e3 } = await supabase.from("locations").upsert(
    {
      id: LOCATION_ID,
      organization_id: ORG_ID,
      name: "Main Office",
      address: "123 Test Street, Dhaka",
      timezone: "Asia/Dhaka",
      office_start_time: "09:00",
      office_end_time: "17:00",
      weekend_days: "{5,6}",
      late_threshold_minutes: 15,
      require_late_reason: true,
      remote_work_allowed: true,
      remote_days_per_week: 2,
      require_remote_approval: true,
      require_remote_reason: true,
      paid_sick_leaves_per_year: 10,
      paid_casual_leaves_per_year: 5,
      invite_code: "INVITE001",
      is_active: true,
    },
    { onConflict: "id" },
  );
  if (e3) {
    console.error("   locations:", e3.message);
    process.exit(1);
  }
  console.log("   Main Office");

  // 5. Insert memberships
  console.log("5/8  Inserting memberships...");
  const { error: e4 } = await supabase.from("memberships").upsert(
    [
      {
        id: JOHN_MEMBERSHIP_ID,
        user_id: users[0].id,
        organization_id: ORG_ID,
        location_id: LOCATION_ID,
        employee_id: "EMP001",
        department: "Management",
        designation: "CEO",
        role: "manager",
        is_owner: true,
        status: "active",
        joining_date: "2026-01-01",
      },
      {
        id: JANE_MEMBERSHIP_ID,
        user_id: users[1].id,
        organization_id: ORG_ID,
        location_id: LOCATION_ID,
        employee_id: "EMP002",
        department: "Engineering",
        designation: "Developer",
        role: "employee",
        is_owner: false,
        status: "active",
        joining_date: "2026-02-01",
      },
    ],
    { onConflict: "id" },
  );
  if (e4) {
    console.error("   memberships:", e4.message);
    process.exit(1);
  }
  console.log("   John (owner/manager), Jane (employee)");

  // 6. Insert billing plan
  console.log("6/8  Inserting billing plan...");
  const { data: plan, error: e5 } = await supabase
    .from("billing_plans")
    .upsert(
      {
        // No `id`: the conflict target is `code`, so sending one tries to repoint the
        // primary key of whatever workspace_monthly plan already exists.
        code: "workspace_monthly",
        name: "Workspace Monthly",
        description: "Monthly subscription",
        amount: 1000.0,
        currency: "BDT",
        interval: "month",
        interval_count: 1,
        interval_unit: "month",
        is_active: true,
      },
      { onConflict: "code", ignoreDuplicates: false },
    )
    .select("id")
    .single();
  if (e5) {
    console.error("   billing_plans:", e5.message);
    process.exit(1);
  }
  console.log("   Workspace Monthly (1000 BDT/month)");

  // 7. Insert organization subscription
  console.log("7/8  Inserting organization subscription...");
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const { error: e6 } = await supabase.from("organization_subscriptions").upsert(
    {
      id: SUB_ID,
      organization_id: ORG_ID,
      plan_id: plan.id,
      status: "active",
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
    },
    { onConflict: "organization_id" },
  );
  if (e6) {
    console.error("   organization_subscriptions:", e6.message);
    process.exit(1);
  }
  console.log("   Active subscription (30 days)");

  // 8. Insert attendance record + set active membership
  console.log("8/8  Inserting attendance record + setting active membership...");
  const checkIn = new Date(now.getTime() - 4 * 60 * 60 * 1000);
  const { error: e7 } = await supabase.from("attendance_records").upsert(
    {
      id: ATTENDANCE_ID,
      organization_id: ORG_ID,
      location_id: LOCATION_ID,
      membership_id: JOHN_MEMBERSHIP_ID,
      attendance_date: now.toISOString().split("T")[0],
      check_in_mode: "office",
      check_in_at: checkIn.toISOString(),
      check_out_at: now.toISOString(),
      late_by_minutes: 0,
      late_review_status: "not_required",
      remote_approval_status: "not_required",
      missing_checkout_status: "not_required",
    },
    { onConflict: "id" },
  );
  if (e7) {
    console.error("   attendance_records:", e7.message);
    process.exit(1);
  }

  const { error: e8 } = await supabase
    .from("app_users")
    .update({ active_membership_id: JOHN_MEMBERSHIP_ID })
    .eq("id", users[0].id);
  if (e8) {
    console.error("   app_users update:", e8.message);
    process.exit(1);
  }
  console.log("   Attendance for today + John's active_membership_id set");

  // Verify
  console.log("\n--- Verification ---");
  const tables = [
    "app_users",
    "organizations",
    "locations",
    "memberships",
    "billing_plans",
    "organization_subscriptions",
    "attendance_records",
  ];
  for (const t of tables) {
    const { count, error } = await supabase.from(t).select("*", { count: "exact", head: true });
    console.log(`   ${t}: ${error ? "ERROR" : count} rows`);
  }

  console.log("\nSeed complete. Test accounts:");
  console.log("  john@testcorp.com / testpass123  (owner)");
  console.log("  jane@testcorp.com / testpass123  (employee)");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
