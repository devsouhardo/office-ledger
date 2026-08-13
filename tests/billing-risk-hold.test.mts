import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const billing = readFileSync(join(root, "src/server/services/billing.ts"), "utf8");
const superadmin = readFileSync(join(root, "src/server/services/superadmin.ts"), "utf8");
const migration = readFileSync(
  join(root, "supabase/migrations/202608140001_risk_hold_and_superadmin_actor_labels.sql"),
  "utf8",
);

test("issue #177: risky validated payments enter a retryable risk_hold state", () => {
  assert.match(migration, /payment_transactions_status_check[\s\S]*'risk_hold'/);
  assert.match(billing, /risk_level\) === "1"[\s\S]*status: "risk_hold"/);
  assert.match(billing, /status: source === "success" \? 202 : 409/);
  assert.match(billing, /CALLBACK_MUTABLE_TRANSACTION_STATUSES[\s\S]*"risk_hold"/);
});

test("issue #177: superadmin can see and revalidate held payments", () => {
  assert.match(superadmin, /\.in\("status", \["failed", "mismatched", "risk_hold"\]\)/);
  assert.match(superadmin, /from\("payment_transactions"\)[\s\S]*\.eq\("organization_id", organizationId\)/);
  assert.match(superadmin, /action === "revalidate_risk_hold"[\s\S]*revalidateRiskHeldPayment/);
});
