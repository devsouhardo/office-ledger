import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("#122 derives first-day grace from approved_at in the location timezone", () => {
  const sql = readFileSync(
    join(
      root,
      "supabase/migrations/202608140020_attendance_timezone_and_late_penalty.sql",
    ),
    "utf8",
  );

  assert.match(
    sql,
    /generate_series\(\(b\.approved_at at time zone b\.timezone\)::date, b\.work_date/,
  );
  assert.match(
    sql,
    /\(b\.approved_at at time zone b\.timezone\)::date <= b\.work_date/,
  );
  assert.doesNotMatch(sql, /generate_series\(b\.approved_at::date/);
});

test("#163 uses penalized visible days for the RPC attendance percentage", () => {
  const sql = readFileSync(
    join(
      root,
      "supabase/migrations/202608140020_attendance_timezone_and_late_penalty.sql",
    ),
    "utf8",
  );

  assert.match(sql, /display_worked_days \/ effective_expected_days/);
  assert.doesNotMatch(sql, /greatest\(worked_days - no_show_days/);
});

test("#125 purge bypass is transaction-local, owner-bound, and avoids trigger DDL", () => {
  const sql = readFileSync(
    join(root, "supabase/migrations/202608140021_purge_audit_trigger_escape.sql"),
    "utf8",
  );

  assert.match(sql, /set_config\('app\.purge_in_progress', 'on', true\)/);
  assert.match(sql, /current_setting\(''app\.purge_in_progress'', true\)/);
  assert.match(sql, /current_user <> %L/);
  assert.doesNotMatch(sql, /alter table public\.audit_logs disable trigger user/i);
  assert.match(
    sql,
    /revoke all on function public\.purge_organization\(uuid\) from public, anon, authenticated/,
  );
});
