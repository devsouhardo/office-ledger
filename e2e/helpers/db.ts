import { createHmac } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

try {
  process.loadEnvFile(path.resolve(__dirname, "../../.env.local"));
} catch {
  // env may already be loaded (CI) — instantiation below fails loudly if not
}

export const DEMO = {
  email: "demo@mail.com",
  password: "11111111",
  name: "Demo Owner",
  phone: "+8801700000001",
};

export const EMPLOYEE = {
  email: "demo.employee@mail.com",
  password: "11111111",
  name: "Demo Employee",
  phone: "+8801700000002",
};

// Second employee: exercised by the join-rejection and deactivation flows
export const EMPLOYEE2 = {
  email: "demo.employee2@mail.com",
  password: "11111111",
  name: "Demo Second",
  phone: "+8801700000003",
};

export const ORG_NAME = "Demo Corp Ltd";

export const SUPERADMIN = {
  mail: "office-ledger-official.org",
  password: process.env.SUPERADMIN_LOGIN_PASSWORD ?? "",
  accessKey: process.env.SUPERADMIN_ACCESS_KEY ?? "",
};
export const KNOWN_OTP = "654321";

const AUTH_DIR = path.resolve(__dirname, "../.auth");
const SHARED_STATE = path.join(AUTH_DIR, "shared.json");

export function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function saveShared(patch: Record<string, unknown>) {
  mkdirSync(AUTH_DIR, { recursive: true });
  const current = readShared();
  writeFileSync(SHARED_STATE, JSON.stringify({ ...current, ...patch }, null, 2));
}

export function readShared(): Record<string, any> {
  try {
    return JSON.parse(readFileSync(SHARED_STATE, "utf8"));
  } catch {
    return {};
  }
}

// Same HMAC the server computes in signupOtpHash(); lets the suite drive the real
// /register UI and then "receive" a known code without intercepting email.
function signupOtpHash(email: string, code: string) {
  const secret =
    process.env.EMAIL_OTP_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) throw new Error("EMAIL_OTP_SECRET missing");
  return createHmac("sha256", secret).update(`signup:${email}:${code}`).digest("hex");
}

export async function forceSignupOtp(email: string, code = KNOWN_OTP) {
  const db = admin();
  const { data: otp, error } = await db
    .from("email_otps")
    .select("id")
    .eq("email", email)
    .eq("purpose", "signup")
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!otp) throw new Error(`No pending signup OTP for ${email}`);
  const { error: updateError } = await db
    .from("email_otps")
    .update({ otp_hash: signupOtpHash(email, code) })
    .eq("id", otp.id);
  if (updateError) throw new Error(updateError.message);
}

// GoTrue admin endpoints intermittently 401 with a JWKS "invalid JWT kid" error on
// hosted projects — a plain retry recovers.
async function withRetry(fn: () => Promise<{ data: any; error: { message: string } | null }>) {
  let lastError = "";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, error } = await fn();
    if (!error) return data;
    lastError = error.message;
    await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
  }
  throw new Error(lastError);
}

export async function findAuthUserByEmail(email: string) {
  const db = admin();
  for (let page = 1; page <= 10; page += 1) {
    const data = await withRetry(() => db.auth.admin.listUsers({ page, perPage: 1000 }));
    const user = (data?.users ?? []).find(
      (u: { email?: string }) => (u.email ?? "").toLowerCase() === email,
    );
    if (user) return user;
    if ((data?.users ?? []).length < 1000) return null;
  }
  return null;
}

export async function getAppUser(email: string) {
  const { data, error } = await admin()
    .from("app_users")
    .select("*")
    .eq("email", email)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function getDemoOrgId(): Promise<string> {
  const user = await getAppUser(DEMO.email);
  if (!user) throw new Error("demo app user not found");
  const { data, error } = await admin()
    .from("memberships")
    .select("organization_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("demo user has no membership");
  return data.organization_id;
}

export async function getInviteCode(organizationId: string): Promise<string> {
  const { data, error } = await admin()
    .from("locations")
    .select("invite_code")
    .eq("organization_id", organizationId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.invite_code) throw new Error("invite code not found");
  return data.invite_code;
}

// Mirrors the superadmin "comp_month" action so the paywalled demo org can be unlocked.
export async function setSubscription(organizationId: string, state: "active" | "inactive") {
  const db = admin();
  const { data: plan, error: planError } = await db
    .from("billing_plans")
    .select("id")
    .eq("code", "workspace_monthly")
    .maybeSingle();
  if (planError || !plan) throw new Error(planError?.message ?? "workspace_monthly plan missing");
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setMonth(periodEnd.getMonth() + 1);
  const payload: Record<string, string | null> =
    state === "active"
      ? {
          organization_id: organizationId,
          plan_id: plan.id,
          status: "active",
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          latest_transaction_id: null,
          updated_at: now.toISOString(),
        }
      : {
          organization_id: organizationId,
          plan_id: plan.id,
          status: "inactive",
          current_period_start: null,
          current_period_end: null,
          latest_transaction_id: null,
          updated_at: now.toISOString(),
        };
  const { error } = await db
    .from("organization_subscriptions")
    .upsert(payload, { onConflict: "organization_id" });
  if (error) throw new Error(error.message);
}

// Admin-API employee seed: the full OTP signup path is already covered by the owner
// account. Only the auth user is created — no app_users profile — so the first
// employee walks the /complete-profile onboarding screen like an OAuth signup would.
// Accounts other than EMPLOYEE get a ready profile (complete-profile is covered once).
export async function seedEmployee(
  account: { email: string; password: string; name: string; phone: string } = EMPLOYEE,
) {
  const db = admin();
  let authUser = await findAuthUserByEmail(account.email);
  if (!authUser) {
    const { data, error } = await db.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { full_name: account.name },
    });
    if (error) throw new Error(error.message);
    authUser = data.user;
  }
  if (account.email !== EMPLOYEE.email) {
    const { error } = await db
      .from("app_users")
      .upsert(
        {
          auth_user_id: authUser!.id,
          full_name: account.name,
          email: account.email,
          phone: account.phone,
        },
        { onConflict: "auth_user_id" },
      );
    if (error) throw new Error(error.message);
  }
}

export async function getMembershipId(email: string): Promise<string> {
  const user = await getAppUser(email);
  if (!user) throw new Error(`${email} has no app user`);
  const { data, error } = await admin()
    .from("memberships")
    .select("id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`${email} has no membership`);
  return data.id;
}

export async function purgeDemoData() {
  const db = admin();
  // Orphaned demo orgs (e.g. from a crashed run that failed mid-setup)
  const { data: demoOrgs } = await db.from("organizations").select("id").eq("name", ORG_NAME);
  for (const org of demoOrgs ?? []) {
    const { count } = await db
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id);
    if (count === 0) await db.from("organizations").delete().eq("id", org.id);
  }
  // DEMO first: purging the owner's org cascades every workspace record (incl. the
  // employee's membership, leave requests, attendance) so the user deletes below
  // can't be blocked by lingering FK references.
  for (const account of [DEMO, EMPLOYEE, EMPLOYEE2]) {
    const appUser = await getAppUser(account.email);
    if (appUser) {
      const { data: memberships } = await db
        .from("memberships")
        .select("organization_id,is_owner")
        .eq("user_id", appUser.id);
      for (const membership of memberships ?? []) {
        if (!membership.is_owner) continue;
        const { data: result } = await db.rpc("purge_organization", {
          p_org_id: membership.organization_id,
        });
        if (result && !(result as any).success) {
          // stuck platform_status from a crashed run — hard-delete, cascades clean up
          await db.from("organizations").delete().eq("id", membership.organization_id);
        }
      }
      const { error: deleteError } = await db.from("app_users").delete().eq("id", appUser.id);
      if (deleteError)
        throw new Error(
          `purge: could not delete app_user ${account.email}: ${deleteError.message}`,
        );
    }
    const authUser = await findAuthUserByEmail(account.email);
    if (authUser) {
      try {
        await withRetry(() => db.auth.admin.deleteUser(authUser.id));
      } catch (error) {
        throw new Error(
          `purge: could not delete auth user ${account.email}: ${(error as Error).message}`,
        );
      }
    }
    await db.from("email_otps").delete().eq("email", account.email);
  }
}
