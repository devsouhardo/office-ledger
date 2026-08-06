import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const shell = readFileSync(join(root, "src/components/AppShell.tsx"), "utf8");
const dashboard = readFileSync(join(root, "src/components/dashboard/DashboardHome.tsx"), "utf8");

test("AppShell bootstrap fetches only shell-owned workspace data", () => {
  const syncSection = shell
    .split("// ── Workspace sync")[1]
    ?.split("// ── Realtime subscriptions")[0];
  assert.ok(syncSection, "workspace sync section should remain identifiable");
  assert.match(syncSection, /fetch\("\/api\/workspaces\/current"/);
  assert.match(syncSection, /fetch\("\/api\/notices"/);
  for (const endpoint of ["attendance", "meetings", "tasks", "complaints"]) {
    assert.doesNotMatch(syncSection, new RegExp(`fetch\\("/api/${endpoint}"`));
  }
});

test("DashboardHome owns the operational datasets it renders", () => {
  for (const endpoint of ["attendance", "meetings", "tasks", "complaints"]) {
    assert.match(dashboard, new RegExp(`fetch\\("/api/${endpoint}"`));
  }
});
