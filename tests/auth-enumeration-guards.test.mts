import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const domain = readFileSync(join(root, "src/server/services/supabase-domain.ts"), "utf8");
const superadmin = readFileSync(join(root, "src/server/services/superadmin.ts"), "utf8");

test("registration does not expose existing-account responses", () => {
  assert.doesNotMatch(domain, /An account with this email already exists/);
  assert.doesNotMatch(domain, /An account already exists for this email/);
  assert.match(domain, /if \(payload\.existingProfile\) return registrationOtpResponse\(\)/);
  assert.match(domain, /if \(recentOtp\) return registrationOtpResponse\(\)/);
  assert.match(domain, /register:\$\{action\}:ip:/);
  assert.match(domain, /register:\$\{action\}:email:/);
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
