import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { currentMonthRangeInTimeZone, dateTimeInTimeZone } from "../src/lib/manager-reporting.ts";
import {
  type BillingAdminClient,
  periodEndFor,
  updateUnfinalizedPaymentTransaction,
} from "../src/server/services/billing.ts";

type AnyRecord = Record<string, any>;

function paymentUpdateAdmin(result: { data: AnyRecord | null; error: AnyRecord | null }) {
  const calls: Array<[string, unknown, unknown?]> = [];
  const builder: any = {
    update(patch: AnyRecord) {
      calls.push(["update", patch]);
      return builder;
    },
    eq(column: string, value: unknown) {
      calls.push(["eq", column, value]);
      return builder;
    },
    in(column: string, values: unknown[]) {
      calls.push(["in", column, values]);
      return builder;
    },
    select(columns: string) {
      calls.push(["select", columns]);
      return builder;
    },
    async maybeSingle() {
      calls.push(["maybeSingle", null]);
      return result;
    },
  };
  const admin: BillingAdminClient = {
    from(table: string) {
      calls.push(["from", table]);
      return builder;
    },
  };
  return { admin, calls };
}

test("issue #178: callback failure writes use CAS and surface a zero-row race", async () => {
  const { admin, calls } = paymentUpdateAdmin({ data: null, error: null });
  const updated = await updateUnfinalizedPaymentTransaction(
    "transaction-1",
    { status: "mismatched" },
    admin,
  );

  assert.equal(updated, null);
  assert.deepEqual(
    calls.find(([method]) => method === "eq"),
    ["eq", "id", "transaction-1"],
  );
  assert.deepEqual(
    calls.find(([method]) => method === "in"),
    [
      "in",
      "status",
      ["initiated", "pending", "failed", "cancelled", "mismatched", "risk_hold"],
    ],
  );
  assert.ok(calls.some(([method]) => method === "maybeSingle"));
});

test("issue #61: subscription calendar periods are computed with UTC setters", () => {
  const start = new Date("2026-01-15T23:30:00.000Z");
  assert.equal(
    periodEndFor({ interval_unit: "month", interval_count: 1 }, start).toISOString(),
    "2026-02-15T23:30:00.000Z",
  );
  assert.equal(
    periodEndFor({ interval_unit: "year", interval_count: 1 }, start).toISOString(),
    "2027-01-15T23:30:00.000Z",
  );
});

test("issue #61: current-month defaults follow the office timezone at month rollover", () => {
  const instant = new Date("2026-07-31T19:30:00.000Z");
  assert.deepEqual(currentMonthRangeInTimeZone(instant, "Asia/Dhaka"), {
    startDate: "2026-08-01",
    endDate: "2026-08-31",
  });
  assert.deepEqual(currentMonthRangeInTimeZone(instant, "America/New_York"), {
    startDate: "2026-07-01",
    endDate: "2026-07-31",
  });
});

test("issue #61: office closing time resolves to the correct UTC instant", () => {
  assert.equal(
    dateTimeInTimeZone("2026-08-06", "17:30", "Asia/Dhaka")?.toISOString(),
    "2026-08-06T11:30:00.000Z",
  );
});

test("issue #82: new organization creation is inside the provisioning rollback boundary", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const service = readFileSync(join(root, "src/server/services/superadmin.ts"), "utf8");
  const handler = service.slice(service.indexOf("export async function handleSuperadminProvision"));
  const managerValidation = handler.indexOf("const { data: existingAppUser");
  const rollbackBoundary = handler.indexOf("try {", handler.indexOf("let membership"));
  const organizationInsert = handler.indexOf('.from("organizations")', rollbackBoundary);
  const rollbackDelete = handler.indexOf('.from("organizations").delete()', organizationInsert);

  assert.ok(managerValidation >= 0 && managerValidation < organizationInsert);
  assert.ok(rollbackBoundary >= 0 && rollbackBoundary < organizationInsert);
  assert.ok(rollbackDelete > organizationInsert);
});
