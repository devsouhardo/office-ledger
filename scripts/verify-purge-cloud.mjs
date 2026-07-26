/**
 * verify-purge-cloud.mjs
 * Runs the corrected cloud purge verification plan (Issues 3.3 + 3.1).
 * Usage: pnpm dev (separate terminal) then pnpm tsx scripts/verify-purge-cloud.mjs
 */

import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const ORG_NAME = "PURGE-TEST-VERIFY";
const MEMBER_EMAIL = "purge-member-test@example.com";
const SITE_URL = "http://localhost:3000";
const SUPERADMIN_LOGIN_ID = "office-ledger-official.org";
const SUPERADMIN_LOGIN_PASSWORD = process.env.SUPERADMIN_LOGIN_PASSWORD;
if (!SUPERADMIN_LOGIN_PASSWORD) {
  throw new Error("Missing SUPERADMIN_LOGIN_PASSWORD environment variable");
}
const COOKIE_NAME = "office_ledger_superadmin_access";
const COOKIE_TTL_MS = 8 * 60 * 60 * 1000;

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

function signAccessCookie(accessKey, principal, expiresAt) {
  return createHmac("sha256", accessKey).update(`${principal}.${expiresAt}`).digest("hex");
}

function superadminCookie(accessKey) {
  const expiresAt = Date.now() + COOKIE_TTL_MS;
  const signature = signAccessCookie(accessKey, SUPERADMIN_LOGIN_ID, expiresAt);
  return `${COOKIE_NAME}=${expiresAt}.${signature}`;
}

async function apiFetch(path, { method = "GET", body, cookie }) {
  const response = await fetch(`${SITE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data };
}

function assertCondition(label, ok, detail = "") {
  if (!ok) throw new Error(`${label}${detail ? `: ${detail}` : ""}`);
  console.log(`  OK ${label}`);
}

async function cleanupExisting(supabase, orgName) {
  const { data: orgs } = await supabase.from("organizations").select("id").eq("name", orgName);
  for (const org of orgs ?? []) {
    await supabase.from("deletion_cleanup_tasks").delete().eq("organization_id", org.id);
    await supabase.from("used_purge_tokens").delete().eq("organization_id", org.id);
    await supabase.from("organizations").delete().eq("id", org.id);
  }

  const { data: staleUsers } = await supabase
    .from("app_users")
    .select("id, auth_user_id")
    .eq("email", MEMBER_EMAIL);
  for (const user of staleUsers ?? []) {
    await supabase.from("app_users").delete().eq("id", user.id);
    if (user.auth_user_id) {
      await supabase.auth.admin.deleteUser(user.auth_user_id).catch(() => null);
    }
  }
}

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const accessKey = env.SUPERADMIN_ACCESS_KEY;
  if (!url || !serviceKey || !accessKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or SUPERADMIN_ACCESS_KEY in .env.local",
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const cookie = superadminCookie(accessKey);

  console.log("\n=== Phase 1: Create disposable org + location ===\n");
  await cleanupExisting(supabase, ORG_NAME);

  const { data: creators, error: creatorError } = await supabase
    .from("app_users")
    .select("id")
    .limit(1);
  if (creatorError || !creators?.length)
    throw new Error(`No app_users for created_by_user_id: ${creatorError?.message}`);
  const creatorId = creators[0].id;

  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .insert({
      name: ORG_NAME,
      billing_email: "purge-test@example.com",
      platform_status: "active",
      created_by_user_id: creatorId,
      is_active: true,
    })
    .select("id, name")
    .single();
  if (orgError) throw new Error(`Create org failed: ${orgError.message}`);
  const orgId = org.id;
  console.log(`  Org created: ${orgId}`);

  const inviteCode = `PURGE${orgId.replace(/-/g, "").slice(0, 8)}`;
  const { data: location, error: locError } = await supabase
    .from("locations")
    .insert({
      organization_id: orgId,
      name: `${ORG_NAME} Office`,
      address: "Test address",
      timezone: "Asia/Dhaka",
      office_start_time: "09:00",
      office_end_time: "17:00",
      weekend_days: [5, 6],
      late_threshold_minutes: 15,
      require_late_reason: true,
      remote_work_allowed: false,
      remote_days_per_week: 0,
      require_remote_approval: true,
      require_remote_reason: false,
      paid_sick_leaves_per_year: 0,
      paid_casual_leaves_per_year: 0,
      invite_code: inviteCode,
      is_active: true,
    })
    .select("id")
    .single();
  if (locError) throw new Error(`Create location failed: ${locError.message}`);
  const locationId = location.id;
  console.log(`  Location created: ${locationId}`);

  console.log("\n=== Phase 2: Deleted org guard (409) ===\n");
  const { error: delStatusError } = await supabase
    .from("organizations")
    .update({ platform_status: "deleted", updated_at: new Date().toISOString() })
    .eq("id", orgId);
  if (delStatusError) throw new Error(`Soft-delete failed: ${delStatusError.message}`);

  const { data: deletedOrg, error: deletedReadError } = await supabase
    .from("organizations")
    .select("platform_status")
    .eq("id", orgId)
    .single();
  if (deletedReadError)
    throw new Error(`Read after soft-delete failed: ${deletedReadError.message}`);
  assertCondition(
    "org soft-deleted in DB",
    deletedOrg.platform_status === "deleted",
    deletedOrg.platform_status,
  );

  const confirmDeleted = await apiFetch(`/api/superadmin/organizations/${orgId}/purge-confirm`, {
    method: "POST",
    cookie,
    body: { reason: "verification test" },
  });
  console.log(`  purge-confirm status: ${confirmDeleted.status}`, confirmDeleted.data);
  assertCondition(
    "409 on deleted org",
    confirmDeleted.status === 409,
    JSON.stringify(confirmDeleted.data),
  );
  assertCondition(
    "deleted error message",
    confirmDeleted.data?.error === "Organization is already deleted.",
    confirmDeleted.data?.error,
  );

  const { error: revertError } = await supabase
    .from("organizations")
    .update({ platform_status: "active", updated_at: new Date().toISOString() })
    .eq("id", orgId);
  if (revertError) throw new Error(`Revert to active failed: ${revertError.message}`);
  console.log("  Reverted org to active");

  console.log("\n=== Phase 3: Auth cleanup setup + full purge ===\n");
  const authUserId = randomUUID();
  const { error: createAuthError } = await supabase.auth.admin.createUser({
    id: authUserId,
    email: MEMBER_EMAIL,
    password: "PurgeTestTemp123!",
    email_confirm: true,
  });
  if (createAuthError) throw new Error(`Create auth user failed: ${createAuthError.message}`);
  console.log(`  Auth user created: ${authUserId}`);

  const { error: appUserError } = await supabase.from("app_users").insert({
    id: authUserId,
    auth_user_id: authUserId,
    full_name: "Purge Test Member",
    email: MEMBER_EMAIL,
    phone: "01700000000",
  });
  if (appUserError) throw new Error(`Insert app_users failed: ${appUserError.message}`);

  const { error: membershipError } = await supabase.from("memberships").insert({
    user_id: authUserId,
    organization_id: orgId,
    location_id: locationId,
    role: "manager",
    is_owner: true,
    status: "active",
    employee_id: "PURGE001",
    designation: "Test Owner",
    approved_at: new Date().toISOString(),
  });
  if (membershipError) throw new Error(`Insert membership failed: ${membershipError.message}`);
  console.log("  app_users + membership inserted");

  const confirmActive = await apiFetch(`/api/superadmin/organizations/${orgId}/purge-confirm`, {
    method: "POST",
    cookie,
    body: { reason: "auth cleanup verification", confirmationSlug: ORG_NAME },
  });
  if (confirmActive.status !== 200) {
    throw new Error(
      `purge-confirm failed: ${confirmActive.status} ${JSON.stringify(confirmActive.data)}`,
    );
  }
  const { confirmationToken } = confirmActive.data ?? {};
  if (!confirmationToken) throw new Error("Missing confirmationToken");

  const execute = await apiFetch(`/api/superadmin/organizations/${orgId}`, {
    method: "DELETE",
    cookie,
    body: { confirmationToken, reason: "auth cleanup verification" },
  });
  console.log(`  purge execute status: ${execute.status}`, execute.data);
  assertCondition(
    "purge execute success",
    execute.status === 200 && execute.data?.success === true,
    JSON.stringify(execute.data),
  );

  console.log("\n=== Phase 3 verify ===\n");
  const { data: orgAfter } = await supabase.from("organizations").select("id").eq("id", orgId);
  assertCondition("org deleted", !orgAfter?.length);

  const { data: tasks } = await supabase
    .from("deletion_cleanup_tasks")
    .select("resource_type, resource_id, status, completed_at, last_error")
    .eq("organization_id", orgId);
  console.log("  cleanup tasks:", tasks);
  assertCondition("cleanup task exists", (tasks?.length ?? 0) > 0);
  assertCondition(
    "all tasks completed",
    (tasks ?? []).every((t) => t.status === "completed" && t.completed_at),
    JSON.stringify(tasks),
  );

  const { data: authLookup, error: authLookupError } =
    await supabase.auth.admin.getUserById(authUserId);
  if (!authLookupError) {
    assertCondition("auth user removed", !authLookup?.user, "user still exists");
  } else {
    const msg = authLookupError.message.toLowerCase();
    assertCondition(
      "auth user removed (not found)",
      msg.includes("not found") || msg.includes("user not found"),
      authLookupError.message,
    );
  }

  console.log("\n=== All purge verification checks passed ===\n");
}

main().catch((error) => {
  console.error("\nVERIFICATION FAILED:", error.message);
  process.exit(1);
});
