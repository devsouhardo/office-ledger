import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { currentMonthRangeInTimeZone, dateOnlyInputValue } from "../src/lib/manager-reporting.ts";

const root = process.cwd();
const employeeProfile = readFileSync(
  join(root, "src/components/dashboard/manager/EmployeeProfileClient.tsx"),
  "utf8",
);
const performanceIndex = readFileSync(
  join(root, "src/components/dashboard/manager/PerformanceIndexClient.tsx"),
  "utf8",
);
const domain = readFileSync(join(root, "src/server/services/supabase-domain.ts"), "utf8");

test("joining-date edit values remain date-only in positive and negative office timezones", () => {
  const dateKey = "2026-08-01";

  assert.equal(dateOnlyInputValue(dateKey), dateKey);
  assert.equal(dateOnlyInputValue(`${dateKey}T00:00:00.000Z`), dateKey);
  assert.equal(dateOnlyInputValue(null), "");
  assert.equal(dateOnlyInputValue("not-a-date"), "");

  assert.notEqual(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(dateKey)),
    dateKey,
    "the old UTC Date conversion demonstrates the negative-offset day shift",
  );
  assert.match(
    employeeProfile,
    /joiningDate: dateOnlyInputValue\(normalized\.employee\.joiningDate\)/,
  );
  assert.doesNotMatch(employeeProfile, /new Date\(normalized\.employee\.joiningDate\)/);
});

test("attendance checkout uses a null compare-and-set and recovers a concurrent winner", () => {
  const checkoutStart = domain.indexOf('if (body.action === "checkout" || !body.action)');
  const checkoutEnd = domain.indexOf("if (!auth.context.isManager)", checkoutStart);
  const checkout = domain.slice(checkoutStart, checkoutEnd);

  assert.ok(checkoutStart >= 0 && checkoutEnd > checkoutStart);
  assert.match(checkout, /\.eq\("id", attendanceId\)\s*\.is\("check_out_at", null\)/);
  assert.match(checkout, /\.select\("\*"\)\s*\.maybeSingle\(\)/);
  assert.match(checkout, /if \(!checkedOut\)/);
  assert.match(checkout, /const \{ data: latest, error: latestError \}/);
  assert.match(checkout, /if \(!latest\.check_out_at\)/);
  assert.doesNotMatch(checkout, /\.select\("\*"\)\s*\.single\(\)/);
});

test("performance month defaults distinguish office timezones at a UTC month boundary", () => {
  const instant = new Date("2026-08-01T00:30:00.000Z");

  assert.deepEqual(currentMonthRangeInTimeZone(instant, "UTC"), {
    startDate: "2026-08-01",
    endDate: "2026-08-31",
  });
  assert.deepEqual(currentMonthRangeInTimeZone(instant, "America/Los_Angeles"), {
    startDate: "2026-07-01",
    endDate: "2026-07-31",
  });
});

test("performance hydration rebases only untouched defaults and subscribes to office", () => {
  assert.match(performanceIndex, /useWorkspaceSlice\("office"\)/);
  assert.doesNotMatch(performanceIndex, /useWorkspaceStore/);
  assert.match(performanceIndex, /if \(timelineWasEditedRef\.current\) return/);
  assert.match(performanceIndex, /currentMonthRangeInTimeZone\(new Date\(\), workspaceTimezone\)/);
  assert.equal(
    performanceIndex.match(/timelineWasEditedRef\.current = true/g)?.length,
    2,
    "both date inputs must protect later user edits from hydration",
  );
});
