import assert from "node:assert/strict";
import test from "node:test";
import {
  countRowsByOrganization,
  distinctUserIds,
  isIsoCalendarDate,
  positivePageNumber,
  resolveMemberUpdateFailure,
  resolvePaginationRange,
  summarizeMembershipStatuses,
  totalPageCount,
} from "../src/server/services/superadmin-query-rules.ts";

// ─── Bug 5: Pagination precision (float inputs) ─────────────────

test("Bug 5.1: MUST-FAIL - positivePageNumber truncates 0.5 to fallback", () => {
  assert.equal(positivePageNumber("0.5", 1), 1);
});

test("Bug 5.2: MUST-FAIL - resolvePaginationRange({page:'0.5',pageSize:null,...}) has from 0 to 19", () => {
  const result = resolvePaginationRange({
    page: "0.5",
    pageSize: null,
    defaultPageSize: 20,
    maxPageSize: 100,
  });
  assert.deepEqual(result, { page: 1, pageSize: 20, from: 0, to: 19 });
});

test("Bug 5.3: MUST-FAIL - resolvePaginationRange({page:null,pageSize:'0.5',...}) has from 0 to 19", () => {
  const result = resolvePaginationRange({
    page: null,
    pageSize: "0.5",
    defaultPageSize: 20,
    maxPageSize: 100,
  });
  assert.deepEqual(result, { page: 1, pageSize: 20, from: 0, to: 19 });
});

test("Bug 5.4: MUST-FAIL - totalPageCount with 0.5 or 0 pageSize returns 1", () => {
  assert.equal(totalPageCount(37, 0.5), 1);
  assert.equal(totalPageCount(37, 0), 1);
});

test("Bug 5.5: passes-today - positivePageNumber rejects null, empty, non-numeric, negative, and zero", () => {
  assert.equal(positivePageNumber(null, 20), 20);
  assert.equal(positivePageNumber(undefined, 20), 20);
  assert.equal(positivePageNumber("", 20), 20);
  assert.equal(positivePageNumber("abc", 20), 20);
  assert.equal(positivePageNumber("-3", 20), 20);
  assert.equal(positivePageNumber("0", 20), 20);
  assert.equal(positivePageNumber("Infinity", 20), 20);
});

test("Bug 5.6: passes-today - resolvePaginationRange(page:'3',pageSize:'50') is correct", () => {
  const result = resolvePaginationRange({
    page: "3",
    pageSize: "50",
    defaultPageSize: 20,
    maxPageSize: 100,
  });
  assert.deepEqual(result, { page: 3, pageSize: 50, from: 100, to: 149 });
});

test("Bug 5.7: passes-today - resolvePaginationRange respects maxPageSize cap", () => {
  const result = resolvePaginationRange({
    page: "1",
    pageSize: "1000",
    defaultPageSize: 20,
    maxPageSize: 100,
  });
  assert.equal(result.pageSize, 100);
  assert.equal(result.to, 99);
});

test("Bug 5.8: MUST-FAIL - invariant loop: from >= 0 && to >= from && integers", () => {
  const pages = ["0.5", "-1", "abc", "0", null, "2", "1000000"];
  const pageSizes = [null, "0.5", "100000", "1"];

  pages.forEach((page) => {
    pageSizes.forEach((pageSize) => {
      const result = resolvePaginationRange({
        page,
        pageSize,
        defaultPageSize: 20,
        maxPageSize: 100,
      });

      assert.ok(
        result.from >= 0,
        `from must be >= 0, got ${result.from} for page=${page}, pageSize=${pageSize}`,
      );
      assert.ok(
        result.to >= result.from,
        `to must be >= from, got to=${result.to} from=${result.from} for page=${page}, pageSize=${pageSize}`,
      );
      assert.ok(Number.isInteger(result.from), `from must be integer, got ${result.from}`);
      assert.ok(Number.isInteger(result.to), `to must be integer, got ${result.to}`);
    });
  });
});

// ─── Bug 3: Membership status summary ────────────────────────────

test("Bug 3.9: passes-today - summarizeMembershipStatuses([]) has all zeros", () => {
  assert.deepEqual(summarizeMembershipStatuses([]), {
    totalMembers: 0,
    byStatus: { active: 0, pending: 0, deactivated: 0, rejected: 0 },
  });
});

test("Bug 3.10: passes-today - summarizeMembershipStatuses counts each status correctly", () => {
  const result = summarizeMembershipStatuses([
    { status: "active" },
    { status: "active" },
    { status: "pending" },
    { status: "rejected" },
    { status: "deactivated" },
  ]);
  assert.equal(result.totalMembers, 5);
  assert.deepEqual(result.byStatus, { active: 2, pending: 1, deactivated: 1, rejected: 1 });
});

test("Bug 3.11: passes-today - unknown/null statuses count toward totalMembers but not a bucket", () => {
  const result = summarizeMembershipStatuses([
    { status: "active" },
    { status: null },
    { status: "" },
    { status: "archived" },
    {},
  ]);
  assert.equal(result.totalMembers, 5);
  assert.deepEqual(result.byStatus, { active: 1, pending: 0, deactivated: 0, rejected: 0 });
  assert.equal(Object.keys(result.byStatus).length, 4);
});

test("Bug 3.12: passes-today - non-mutation with Object.freeze", () => {
  const input = Object.freeze([
    Object.freeze({ status: "active" }),
    Object.freeze({ status: null }),
  ]);
  const result = summarizeMembershipStatuses(input);
  assert.ok(result);
});

test("Bug 3.13: passes-today - distinctUserIds deduplicates and filters", () => {
  assert.deepEqual(
    distinctUserIds([
      { user_id: "a" },
      { user_id: "b" },
      { user_id: "a" },
      { user_id: null },
      { user_id: "" },
      {},
    ]),
    ["a", "b"],
  );
});

test("Bug 3.14: passes-today - distinctUserIds([]) returns empty", () => {
  assert.deepEqual(distinctUserIds([]), []);
});

// ─── Bug 4: Count rows by organization ──────────────────────────

test("Bug 4.16: passes-today - countRowsByOrganization with multiple orgs", () => {
  const result = countRowsByOrganization(
    [{ organization_id: "o1" }, { organization_id: "o1" }, { organization_id: "o2" }],
    ["o1", "o2", "o3"],
  );
  assert.equal(result.get("o1"), 2);
  assert.equal(result.get("o2"), 1);
  assert.equal(result.get("o3"), 0);
  assert.equal(result.size, 3);
});

test("Bug 4.17: passes-today - countRowsByOrganization ignores rows outside organizationIds", () => {
  const result = countRowsByOrganization(
    [{ organization_id: "other" }, { organization_id: null }, {}],
    ["o1"],
  );
  assert.equal(result.get("o1"), 0);
  assert.equal(result.size, 1);
});

test("Bug 4.18: passes-today - countRowsByOrganization with empty organizationIds returns empty map", () => {
  const result = countRowsByOrganization([{ organization_id: "o1" }], []);
  assert.equal(result.size, 0);
});

test("Bug 4.19: passes-today - countRowsByOrganization deduplicates organizationIds", () => {
  const result = countRowsByOrganization(
    [{ organization_id: "o1" }, { organization_id: "o1" }],
    ["o1", "o1"],
  );
  assert.equal(result.size, 1);
  assert.equal(result.get("o1"), 2);
});

// ─── Bug 6: Member update failure resolution ─────────────────────

test("Bug 6.21: passes-today - unique violation returns 409", () => {
  const result = resolveMemberUpdateFailure({
    membershipErrorMessage: "dup",
    isUniqueViolation: true,
    rollbackErrorMessage: null,
  });
  assert.deepEqual(result, {
    status: 409,
    message: "That employee ID is already assigned in this organization.",
  });
});

test("Bug 6.22: passes-today - non-unique error returns 500 with membership message", () => {
  const result = resolveMemberUpdateFailure({
    membershipErrorMessage: "boom",
    isUniqueViolation: false,
    rollbackErrorMessage: null,
  });
  assert.deepEqual(result, { status: 500, message: "boom" });
});

test("Bug 6.23: MUST-FAIL - rollback error should be included in the message", () => {
  const result = resolveMemberUpdateFailure({
    membershipErrorMessage: "boom",
    isUniqueViolation: false,
    rollbackErrorMessage: "rollback denied",
  });
  assert.equal(result.status, 500);
  assert.ok(result.message.includes("boom"), "message should include membershipErrorMessage");
  assert.ok(
    result.message.includes("rollback denied"),
    "message should include rollbackErrorMessage",
  );
});

test("Bug 6.24: MUST-FAIL - unique violation with rollback error returns 500, not 409", () => {
  const result = resolveMemberUpdateFailure({
    membershipErrorMessage: "dup",
    isUniqueViolation: true,
    rollbackErrorMessage: "rollback denied",
  });
  assert.equal(result.status, 500);
  assert.ok(
    result.message.includes("rollback denied"),
    "message should include rollbackErrorMessage",
  );
});

test("Bug 6.25: MUST-FAIL - empty rollbackErrorMessage should change the message", () => {
  const result = resolveMemberUpdateFailure({
    membershipErrorMessage: "boom",
    isUniqueViolation: false,
    rollbackErrorMessage: "",
  });
  assert.equal(result.status, 500);
  assert.notEqual(
    result.message,
    "boom",
    "message should differ from plain membershipErrorMessage when rollbackErrorMessage is empty",
  );
});

// ─── Bug 7: ISO calendar date validation ─────────────────────────

test("Bug 7.26: MUST-FAIL - invalid dates are rejected", () => {
  assert.equal(isIsoCalendarDate("2026-02-30"), false, "2026-02-30 does not exist");
  assert.equal(isIsoCalendarDate("2025-02-29"), false, "2025-02-29 does not exist");
  assert.equal(isIsoCalendarDate("2026-13-01"), false, "month 13 does not exist");
  assert.equal(isIsoCalendarDate("2026-00-10"), false, "month 0 does not exist");
  assert.equal(isIsoCalendarDate("2026-01-00"), false, "day 0 does not exist");
  assert.equal(isIsoCalendarDate("2026-01-32"), false, "day 32 does not exist");
});

test("Bug 7.27: passes-today - valid ISO dates are accepted", () => {
  assert.equal(isIsoCalendarDate("2026-01-02"), true);
  assert.equal(isIsoCalendarDate("2024-02-29"), true);
  assert.equal(isIsoCalendarDate("2028-02-29"), true);
  assert.equal(isIsoCalendarDate("2026-12-31"), true);
  assert.equal(isIsoCalendarDate("1999-01-01"), true);
});

test("Bug 7.28: passes-today - non-ISO formats are rejected", () => {
  assert.equal(isIsoCalendarDate("2026-1-2"), false);
  assert.equal(isIsoCalendarDate("01/02/2026"), false);
  assert.equal(isIsoCalendarDate("2026-01-02T10:00:00Z"), false);
  assert.equal(isIsoCalendarDate("20260102"), false);
  assert.equal(isIsoCalendarDate("  2026-01-02"), false);
});

test("Bug 7.29: passes-today - empty string is false (caller short-circuits empty to null)", () => {
  assert.equal(isIsoCalendarDate(""), false);
  // The caller (superadmin.ts) checks for empty and treats it as null before calling this,
  // so this still clears the field properly.
});

test("Bug 7.30: MUST-FAIL - year 0000 is rejected (Postgres has no year 0)", () => {
  // Postgres has no year 0; '0000-01-01'::date raises "date/time field value out of range",
  // which is the exact 500 Bug 7 exists to prevent. JS treats proleptic year 0 as a leap year,
  // so the round-trip alone accepts all three.
  assert.equal(isIsoCalendarDate("0000-01-01"), false);
  assert.equal(isIsoCalendarDate("0000-12-31"), false);
  assert.equal(isIsoCalendarDate("0000-02-29"), false);
});

test("Bug 7.31: passes-today - year 0001 is accepted (floor constraint only)", () => {
  assert.equal(isIsoCalendarDate("0001-01-01"), true);
});

test("Bug 7.32: MUST-FAIL - timezone safety (UTC+14 and UTC-11)", () => {
  // Removing the Z from new Date(`${value}T00:00:00Z`) makes the parse local-time; under UTC+14
  // every valid date then serializes back one day earlier and is rejected — yet all current date
  // tests pass on a UTC CI box. This test ensures the Z anchor is present.
  const originalTZ = process.env.TZ;
  try {
    process.env.TZ = "Pacific/Kiritimati";
    assert.equal(isIsoCalendarDate("2026-01-02"), true, "2026-01-02 should be valid in UTC+14");
    assert.equal(isIsoCalendarDate("2026-02-30"), false, "2026-02-30 should be invalid in UTC+14");

    process.env.TZ = "Pacific/Midway";
    assert.equal(isIsoCalendarDate("2026-01-02"), true, "2026-01-02 should be valid in UTC-11");
    assert.equal(isIsoCalendarDate("2026-02-30"), false, "2026-02-30 should be invalid in UTC-11");
  } finally {
    process.env.TZ = originalTZ;
  }
  // Note: Node re-reads process.env.TZ per Date construction on the supported platforms.
  // If this test is broken on a future Node version, it indicates that Node stopped
  // respecting TZ changes mid-process; the isIsoCalendarDate function itself is not wrong.
});
