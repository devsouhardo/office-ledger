import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const service = readFileSync(join(root, "src/server/services/superadmin.ts"), "utf8");
const platformOpsMigration = readFileSync(
  join(root, "supabase/migrations/202606110001_superadmin_platform_ops.sql"),
  "utf8",
);
const attributionMigration = readFileSync(
  join(root, "supabase/migrations/202608140001_risk_hold_and_superadmin_actor_labels.sql"),
  "utf8",
);

test("issue #187: cookie superadmin does not fabricate an app_users foreign-key id", () => {
  assert.match(
    platformOpsMigration,
    /suspended_by_user_id uuid references public\.app_users\(id\)/i,
  );
  assert.doesNotMatch(service, /00000000-0000-0000-0000-000000000001/);
  assert.match(service, /appUser: null as \{ id: string \} \| null/);
  assert.match(service, /actor_user_id: input\.actorUserId \?\? null/);
  assert.match(
    service,
    /if \(action === "suspend"\)[\s\S]*?suspended_by_user_id: auth\.context\.appUser\?\.id \?\? null/,
  );
});

test("issue #187: platform actions retain a stable non-user principal label", () => {
  assert.match(attributionMigration, /audit_logs[\s\S]*actor_label text/i);
  assert.match(attributionMigration, /organizations[\s\S]*suspended_by_actor_label text/i);
  assert.match(service, /actor_label: superadminPrincipal\(\)/);
  assert.match(service, /suspended_by_actor_label: auth\.context\.actorLabel/);

  const auditActions = Array.from(
    service.matchAll(/action:\s*(?:`([^`]+)`|"([^"]+)")/g),
    (match) => match[1] ?? match[2],
  ).filter((action) => action?.includes("superadmin"));

  assert.ok(auditActions.length > 0);
  assert.ok(auditActions.every((action) => action.startsWith("superadmin.")));
});
