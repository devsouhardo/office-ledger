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

test("issue #187: platform audit rows retain stable superadmin source attribution", () => {
  const auditActions = Array.from(
    service.matchAll(/action:\s*(?:`([^`]+)`|"([^"]+)")/g),
    (match) => match[1] ?? match[2],
  ).filter((action) => action?.includes("superadmin"));

  assert.ok(auditActions.length > 0);
  assert.ok(auditActions.every((action) => action.startsWith("superadmin.")));
});
