import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  applyApprovedHolidayRequest,
  attendanceReviewTransition,
  canManageTarget,
  type DomainContext,
  rollbackHolidayRequestApproval,
  shouldMarkMissingCheckoutPending,
} from "../src/server/services/supabase-domain.ts";

const root = process.cwd();
const service = readFileSync(join(root, "src/server/services/supabase-domain.ts"), "utf8");

function context(overrides: Partial<DomainContext> = {}): DomainContext {
  return {
    authUser: { id: "user-a" },
    appUser: { id: "app-user-a" },
    membership: {
      id: "member-a",
      organization_id: "org-a",
      location_id: "location-a",
    },
    organization: { id: "org-a" },
    location: { id: "location-a" },
    isManager: true,
    isOwner: true,
    isSuperadmin: false,
    role: "manager",
    ...overrides,
  };
}

test("owners can manage only members in their own location", () => {
  const owner = context();
  assert.equal(
    canManageTarget(owner, {
      organization_id: "org-a",
      location_id: "location-a",
      role: "manager",
      is_owner: true,
    }),
    true,
  );
  assert.equal(
    canManageTarget(owner, {
      organization_id: "org-a",
      location_id: "location-b",
      role: "employee",
      is_owner: false,
    }),
    false,
  );
  assert.equal(
    canManageTarget(owner, {
      organization_id: "org-b",
      location_id: "location-a",
      role: "employee",
      is_owner: false,
    }),
    false,
  );
  assert.equal(
    canManageTarget(context({ isSuperadmin: true }), {
      organization_id: "org-b",
      location_id: "location-b",
      role: "manager",
      is_owner: true,
    }),
    true,
  );
});

test("non-owner managers remain limited to employees in their location", () => {
  const manager = context({ isOwner: false });
  assert.equal(
    canManageTarget(manager, {
      organization_id: "org-a",
      location_id: "location-a",
      role: "employee",
      is_owner: false,
    }),
    true,
  );
  assert.equal(
    canManageTarget(manager, {
      organization_id: "org-a",
      location_id: "location-a",
      role: "manager",
      is_owner: false,
    }),
    false,
  );
});

test("each attendance review action identifies the terminal-state column it must claim", () => {
  const cases = [
    ["approve_remote", "remote_approval_status", "approved"],
    ["reject_remote", "remote_approval_status", "rejected"],
    ["excuse_late", "late_review_status", "excused"],
    ["keep_late", "late_review_status", "kept_late"],
    ["review_missing_checkout", "missing_checkout_status", "reviewed"],
  ] as const;

  for (const [action, pendingField, nextStatus] of cases) {
    const transition = attendanceReviewTransition(
      action,
      "reviewer-a",
      "2026-08-06T12:00:00.000Z",
      "noted",
    );
    assert.ok(transition);
    assert.equal(transition.pendingField, pendingField);
    assert.equal(transition.patch[pendingField], nextStatus);
  }
  assert.equal(attendanceReviewTransition("replay_unknown", null, "now"), null);
});

test("issue #78: open attendance becomes pending only after its office-local shift ends", () => {
  const location = {
    timezone: "Asia/Dhaka",
    office_start_time: "09:00",
    office_end_time: "17:00",
  };
  const openRecord = {
    attendance_date: "2026-08-13",
    check_in_at: "2026-08-13T03:15:00.000Z",
    check_out_at: null,
    missing_checkout_status: "not_required",
  };

  assert.equal(
    shouldMarkMissingCheckoutPending(openRecord, location, new Date("2026-08-13T11:00:00.000Z")),
    false,
  );
  assert.equal(
    shouldMarkMissingCheckoutPending(openRecord, location, new Date("2026-08-13T11:01:00.000Z")),
    true,
  );
  assert.equal(
    shouldMarkMissingCheckoutPending(
      { ...openRecord, check_out_at: "2026-08-13T10:59:00.000Z" },
      location,
      new Date("2026-08-13T11:01:00.000Z"),
    ),
    false,
  );

  const overnightLocation = {
    timezone: "America/New_York",
    office_start_time: "22:00",
    office_end_time: "06:00",
  };
  const overnightRecord = {
    attendance_date: "2026-08-13",
    check_in_at: "2026-08-14T02:30:00.000Z",
    check_out_at: null,
    missing_checkout_status: "not_required",
  };
  assert.equal(
    shouldMarkMissingCheckoutPending(
      overnightRecord,
      overnightLocation,
      new Date("2026-08-14T09:59:00.000Z"),
    ),
    false,
  );
  assert.equal(
    shouldMarkMissingCheckoutPending(
      overnightRecord,
      overnightLocation,
      new Date("2026-08-14T10:01:00.000Z"),
    ),
    true,
  );
});

type FakeResult = { data: Record<string, unknown> | null; error: { message: string } | null };

function fakeAdmin(terminalResult: FakeResult) {
  const calls = {
    table: "",
    insert: null as Record<string, unknown> | null,
    update: null as Record<string, unknown> | null,
    eq: [] as Array<[string, unknown]>,
  };
  const builder = {
    insert(payload: Record<string, unknown>) {
      calls.insert = payload;
      return builder;
    },
    update(payload: Record<string, unknown>) {
      calls.update = payload;
      return builder;
    },
    eq(column: string, value: unknown) {
      calls.eq.push([column, value]);
      return builder;
    },
    select() {
      return builder;
    },
    async single() {
      return terminalResult;
    },
    async maybeSingle() {
      return terminalResult;
    },
  };
  return {
    calls,
    admin: {
      from(table: string) {
        calls.table = table;
        return builder;
      },
    },
  };
}

const holidayRequest = {
  action: "edit",
  holiday_id: "holiday-a",
  organization_id: "org-a",
  location_id: "location-a",
  requested_date: "2026-08-10",
  requested_title: "Updated holiday",
  requested_note: "Office closed",
  requested_by_membership_id: "requester-a",
};

test("approved holiday edits are location-scoped and surface mutation failures", async () => {
  const success = fakeAdmin({ data: { id: "holiday-a" }, error: null });
  await applyApprovedHolidayRequest(
    success.admin,
    holidayRequest,
    "owner-a",
    "2026-08-06T12:00:00.000Z",
  );
  assert.equal(success.calls.table, "office_holidays");
  assert.deepEqual(success.calls.eq, [
    ["id", "holiday-a"],
    ["location_id", "location-a"],
  ]);
  assert.equal(success.calls.update?.title, "Updated holiday");

  const dbFailure = fakeAdmin({ data: null, error: { message: "write failed" } });
  await assert.rejects(
    applyApprovedHolidayRequest(dbFailure.admin, holidayRequest, "owner-a", "reviewed-at"),
    /write failed/,
  );

  const missingHoliday = fakeAdmin({ data: null, error: null });
  await assert.rejects(
    applyApprovedHolidayRequest(missingHoliday.admin, holidayRequest, "owner-a", "reviewed-at"),
    /no longer exists/,
  );
});

test("approved holiday creates and removals check their database results", async () => {
  const create = fakeAdmin({ data: { id: "holiday-new" }, error: null });
  await applyApprovedHolidayRequest(
    create.admin,
    { ...holidayRequest, action: "create", holiday_id: null },
    "owner-a",
    "approved-at",
  );
  assert.equal(create.calls.insert?.location_id, "location-a");
  assert.equal(create.calls.insert?.approved_by_membership_id, "owner-a");

  const remove = fakeAdmin({ data: { id: "holiday-a" }, error: null });
  await applyApprovedHolidayRequest(
    remove.admin,
    { ...holidayRequest, action: "remove" },
    "owner-a",
    "approved-at",
  );
  assert.deepEqual(remove.calls.update, {
    is_active: false,
    removed_by_membership_id: "owner-a",
    removed_at: "approved-at",
  });
  assert.deepEqual(remove.calls.eq, [
    ["id", "holiday-a"],
    ["location_id", "location-a"],
  ]);
});

test("holiday approval rollback restores a retryable pending request with a CAS", async () => {
  const fake = fakeAdmin({ data: { id: "request-a" }, error: null });
  await rollbackHolidayRequestApproval(fake.admin, "request-a", "reviewed-at");
  assert.deepEqual(fake.calls.update, {
    status: "pending",
    reviewed_by_membership_id: null,
    reviewed_at: null,
    rejection_note: null,
  });
  assert.deepEqual(fake.calls.eq, [
    ["id", "request-a"],
    ["status", "approved"],
    ["reviewed_at", "reviewed-at"],
  ]);
});

test("audit, owner safeguards, attendance, and leave updates retain location/CAS query guards", () => {
  const auditHandler = service.slice(
    service.indexOf("export async function handleAuditLog"),
    service.indexOf("export async function handleLocations"),
  );
  assert.match(auditHandler, /\.eq\("location_id", locationId\)/);

  const membershipHandler = service.slice(
    service.indexOf("export async function handleMembershipAction"),
    service.indexOf("export async function handleAttendance"),
  );
  assert.equal(membershipHandler.match(/\.eq\("location_id", target\.location_id\)/g)?.length, 2);

  const attendanceHandler = service.slice(
    service.indexOf("export async function handleAttendance"),
    service.indexOf("export async function handleLeaveRequests"),
  );
  assert.match(attendanceHandler, /\.eq\(transition\.pendingField, "pending"\)/);
  assert.match(attendanceHandler, /if \(!data\) return jsonError\([\s\S]+?409\);/);

  const leaveHandler = service.slice(
    service.indexOf("export async function handleLeaveRequestAction"),
    service.indexOf("export function serializeTask"),
  );
  assert.match(leaveHandler, /\.eq\("status", "pending"\)/);
  assert.match(leaveHandler, /\.maybeSingle\(\)/);

  const holidayHandler = service.slice(
    service.indexOf("export async function handleHolidayRequestAction"),
    service.indexOf("function officeNetworkPolicyPinnedNotification"),
  );
  assert.match(holidayHandler, /catch \(mutationError\)[\s\S]+rollbackHolidayRequestApproval/);
});
