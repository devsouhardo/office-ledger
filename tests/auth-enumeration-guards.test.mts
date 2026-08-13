import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const domain = readFileSync(join(root, "src/server/services/supabase-domain.ts"), "utf8");
const superadmin = readFileSync(join(root, "src/server/services/superadmin.ts"), "utf8");
const otpAtomicGuards = readFileSync(
  join(root, "supabase/migrations/202608130004_email_otp_atomic_guards.sql"),
  "utf8",
);

test("registration does not expose existing-account responses", () => {
  assert.doesNotMatch(domain, /An account with this email already exists/);
  assert.doesNotMatch(domain, /An account already exists for this email/);
  assert.match(domain, /if \(payload\.existingProfile\) return registrationOtpResponse\(\)/);
  assert.match(domain, /if \(!recentOtp\) return registrationOtpResponse\(\)/);
  assert.match(domain, /register:\$\{action\}:ip:/);
  assert.match(domain, /register:\$\{action\}:email:/);
});

test("registration OTP races are guarded by Postgres", () => {
  assert.match(domain, /otpError\?\.code === "23505"/);
  assert.match(domain, /admin\.rpc\(\s*"claim_email_otp_attempt"/);
  assert.doesNotMatch(domain, /attempts: Number\(otp\.attempts/);
  assert.match(
    otpAtomicGuards,
    /create unique index if not exists email_otps_active_email_purpose_idx[\s\S]*where consumed_at is null/,
  );
  assert.match(
    otpAtomicGuards,
    /update public\.email_otps[\s\S]*attempts = attempts \+ 1[\s\S]*attempts < max_attempts[\s\S]*returning \*/,
  );
});

test("superadmin factors have one failure and admitted failures are audited", () => {
  assert.equal(
    superadmin.match(/Invalid superadmin credentials\./g)?.length,
    1,
    "credential failures should share one client-visible message",
  );
  assert.match(superadmin, /superadmin:login:global/);
  assert.match(superadmin, /superadmin:login:ip:/);
  assert.match(superadmin, /action: "superadmin\.access\.failed"/);
  assert.doesNotMatch(superadmin, /Invalid superadmin access key/);
  assert.doesNotMatch(superadmin, /Invalid superadmin login credentials/);
});
