// tests/purge-auth-cleanup.test.mts

import assert from "node:assert/strict";
import test from "node:test";
import {
  type CleanupAuthTask,
  cleanupAuthUsers,
  type PurgeAuthAdminClient,
  selectRetryableCleanupTasks,
} from "../src/server/services/purge-auth-cleanup.ts";
import { AUTH_CLEANUP_PROTECTING_STATUSES } from "../src/server/services/purge-organization-rules.ts";

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const AUTH_USER_ID = "auth-user-y";
const APP_USER_ID = "app-user-y";

type MembershipRow = {
  id: string;
  user_id: string;
  organization_id: string;
  status: string;
};

type StoreRow = CleanupAuthTask & { last_error?: string | null; completed_at?: string | null };

function createMockAdmin(options: {
  tasks: StoreRow[];
  deleteUserImpl: (id: string) => Promise<{ error: { message: string } | null }>;
  appUsersByAuthId?: Record<string, { id: string }>;
  orgsByCreatorId?: Record<string, { id: string }[]>;
  memberships?: MembershipRow[];
  failUpdateWhenStatus?: string;
}) {
  const taskStore = new Map(options.tasks.map((t) => [t.id, { ...t }]));
  const appUsersByAuthId = options.appUsersByAuthId ?? {};
  const orgsByCreatorId = options.orgsByCreatorId ?? {};
  const membershipRows = options.memberships ?? [];
  const failUpdateWhenStatus = options.failUpdateWhenStatus;

  function tasksQuery() {
    const state: { statusIn?: string[] } = {};
    const builder: any = {
      select() {
        return builder;
      },
      eq() {
        return builder;
      },
      in(_col: string, vals: string[]) {
        state.statusIn = vals;
        return builder;
      },
      limit() {
        return {
          // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
          then(resolve: (v: unknown) => void) {
            const rows = [...taskStore.values()].filter((t) =>
              state.statusIn ? state.statusIn.includes(t.status) : true,
            );
            resolve({ data: rows, error: null });
          },
        };
      },
      update(patch: Record<string, unknown>) {
        return {
          eq(_col: string, id: string) {
            if (failUpdateWhenStatus && patch.status === failUpdateWhenStatus) {
              return Promise.resolve({
                error: { message: `mock update failure for ${patch.status}` },
              });
            }
            const row = taskStore.get(id);
            if (row) Object.assign(row, patch);
            return Promise.resolve({ error: null });
          },
        };
      },
    };
    return builder;
  }

  function appUsersQuery() {
    let authUserId: string | null = null;
    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: string) {
        if (col === "auth_user_id") authUserId = val;
        return builder;
      },
      maybeSingle() {
        const user = authUserId ? appUsersByAuthId[authUserId] : null;
        return Promise.resolve({ data: user ?? null, error: null });
      },
    };
    return builder;
  }

  function orgsQuery() {
    let creatorId: string | null = null;
    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: string) {
        if (col === "created_by_user_id") creatorId = val;
        return Promise.resolve({
          data: creatorId ? (orgsByCreatorId[creatorId] ?? []) : [],
          error: null,
        });
      },
    };
    return builder;
  }

  /**
   * Tolerant fake for the memberships table: the real fix could shape its query
   * several ways, so every combinator below actually filters, and the builder is
   * thenable at any point in the chain (matching PostgrestBuilder). A query with
   * no filters at all still returns every row, so a guard that forgets to scope
   * by user or to exclude the purged org cannot pass vacuously.
   */
  function membershipsQuery() {
    const eqFilters: [string, string][] = [];
    const neqFilters: [string, string][] = [];
    const inFilters: [string, string[]][] = [];
    let limitCount: number | null = null;

    function rows() {
      const matched = membershipRows.filter(
        (m) =>
          eqFilters.every(([col, val]) => (m as Record<string, string>)[col] === val) &&
          neqFilters.every(([col, val]) => (m as Record<string, string>)[col] !== val) &&
          inFilters.every(([col, vals]) => vals.includes((m as Record<string, string>)[col])),
      );
      return limitCount === null ? matched : matched.slice(0, limitCount);
    }

    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: string) {
        eqFilters.push([col, val]);
        return builder;
      },
      neq(col: string, val: string) {
        neqFilters.push([col, val]);
        return builder;
      },
      in(col: string, vals: string[]) {
        inFilters.push([col, vals]);
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      // PostgREST raises PGRST116 when maybeSingle() sees more than one row, so a
      // dropped .limit(1) must surface here rather than silently taking rows()[0].
      maybeSingle() {
        const matched = rows();
        if (matched.length > 1)
          return Promise.resolve({
            data: null,
            error: {
              code: "PGRST116",
              message: "JSON object requested, multiple (or no) rows returned",
            },
          });
        return Promise.resolve({ data: matched[0] ?? null, error: null });
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        resolve({ data: rows(), error: null });
      },
    };
    return builder;
  }

  const admin: PurgeAuthAdminClient = {
    from(table: string) {
      if (table === "deletion_cleanup_tasks") return tasksQuery();
      if (table === "app_users") return appUsersQuery();
      if (table === "organizations") return orgsQuery();
      if (table === "memberships") return membershipsQuery();
      throw new Error(`unexpected table ${table}`);
    },
    auth: {
      admin: {
        deleteUser: options.deleteUserImpl,
      },
    },
  };

  return { admin, taskStore };
}

test("Bug 2: selectRetryableCleanupTasks includes failed under max_retries", () => {
  const tasks: CleanupAuthTask[] = [
    { id: "1", resource_id: "a", status: "pending", retry_count: 0, max_retries: 3 },
    { id: "2", resource_id: "b", status: "failed", retry_count: 1, max_retries: 3 },
    { id: "3", resource_id: "c", status: "failed", retry_count: 3, max_retries: 3 },
    { id: "4", resource_id: "d", status: "completed", retry_count: 0, max_retries: 3 },
  ];
  assert.deepEqual(
    selectRetryableCleanupTasks(tasks).map((t) => t.id),
    ["1", "2"],
  );
});

test("Bug 2 / TC-11: transient deleteUser failure marks failed with retry_count=1", async () => {
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "pending",
        retry_count: 0,
        max_retries: 3,
      },
    ],
    deleteUserImpl: async () => ({ error: { message: "temporary unavailable" } }),
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(result.completed, 0);
  assert.equal(result.failed, 1);
  assert.equal(result.exhausted, 0);

  const row = taskStore.get("task-1")!;
  assert.equal(row.status, "failed");
  assert.equal(row.retry_count, 1);
  assert.match(String(row.last_error), /temporary unavailable/i);
});

test("Bug 2 / TC-11: re-trigger cleanupAuthUsers retries failed task and deletes user", async () => {
  let deleted = false;
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "failed",
        retry_count: 1,
        max_retries: 3,
        last_error: "temporary unavailable",
      },
    ],
    deleteUserImpl: async (id) => {
      assert.equal(id, AUTH_USER_ID);
      deleted = true;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(result.completed, 1);
  assert.equal(result.failed, 0);
  assert.equal(deleted, true);
  assert.equal(taskStore.get("task-1")!.status, "completed");
});

test("Bug 2: exhausted tasks (retry_count >= max_retries) are not selected", async () => {
  let deleteCalls = 0;
  const { admin } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "failed",
        retry_count: 3,
        max_retries: 3,
      },
    ],
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(result.completed, 0);
  assert.equal(deleteCalls, 0);
});

test("failed status write after successful deleteUser is counted as failed, not completed", async () => {
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "pending",
        retry_count: 0,
        max_retries: 3,
      },
    ],
    deleteUserImpl: async () => ({ error: null }),
    failUpdateWhenStatus: "completed",
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(result.completed, 0);
  assert.equal(result.failed, 1);
  assert.equal(taskStore.get("task-1")!.status, "failed");
  assert.match(String(taskStore.get("task-1")!.last_error), /Failed to mark task completed/);
});

test("Bug 3 / TC-9: skip deleteUser when user still created_by on another org", async () => {
  let deleteCalls = 0;
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "pending",
        retry_count: 0,
        max_retries: 3,
      },
    ],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    orgsByCreatorId: { [APP_USER_ID]: [{ id: "org-b-surviving" }] },
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.completed, 1);
  assert.equal(taskStore.get("task-1")!.status, "completed");
  assert.match(String(taskStore.get("task-1")!.last_error), /Skipped: user still created_by/);
});

// ---------------------------------------------------------------------------
// Bug 5 (cross-tenant data loss): the async sweep must re-check the SAME
// predicate the outbox used when queueing the task. purge_organization only
// queues an auth_user delete when the user has no membership outside the purged
// org in status ('active','pending','rejected','deactivated') —
// supabase/migrations/202608140021_purge_audit_trigger_escape.sql:188-193.
// Between queueing and the (possibly retried) sweep, the user can gain a
// membership in an unrelated surviving org; deleting auth.users then cascades
// app_users (supabase/schema.sql:3944) and that org's membership away.
// Invariant: cleanupAuthUsers must skip deleteUser whenever the user holds a
// membership in a protecting status in ANY org other than the purged one, and
// must still delete when they do not.
// ---------------------------------------------------------------------------

const OTHER_ORG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THIRD_ORG_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function pendingTask(id = "task-1"): StoreRow {
  return { id, resource_id: AUTH_USER_ID, status: "pending", retry_count: 0, max_retries: 3 };
}

for (const status of AUTH_CLEANUP_PROTECTING_STATUSES) {
  test(`Bug 5 / TC-14: skip deleteUser when user has a '${status}' membership in a surviving org`, async () => {
    let deleteCalls = 0;
    const { admin, taskStore } = createMockAdmin({
      tasks: [pendingTask()],
      appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
      orgsByCreatorId: {},
      memberships: [
        { id: "m-purged", user_id: APP_USER_ID, organization_id: ORG_ID, status: "active" },
        { id: "m-other", user_id: APP_USER_ID, organization_id: OTHER_ORG_ID, status },
      ],
      deleteUserImpl: async () => {
        deleteCalls += 1;
        return { error: null };
      },
    });

    const result = await cleanupAuthUsers(ORG_ID, admin);
    assert.equal(deleteCalls, 0, `deleteUser must not run for a '${status}' membership holder`);
    assert.equal(result.skipped, 1);
    assert.equal(result.completed, 1);
    assert.equal(result.failed, 0);

    const row = taskStore.get("task-1")!;
    assert.equal(row.status, "completed");
    assert.match(String(row.last_error), /skip/i);
    assert.match(String(row.last_error), /member/i);
  });
}

test("Bug 5 / TC-14: skip persists on the retry path (failed task, retry_count=1)", async () => {
  let deleteCalls = 0;
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      {
        id: "task-1",
        resource_id: AUTH_USER_ID,
        status: "failed",
        retry_count: 1,
        max_retries: 3,
        last_error: "temporary unavailable",
      },
    ],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    memberships: [
      { id: "m-other", user_id: APP_USER_ID, organization_id: OTHER_ORG_ID, status: "active" },
    ],
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.completed, 1);
  assert.equal(result.failed, 0);
  const row = taskStore.get("task-1")!;
  assert.equal(row.status, "completed");
  assert.equal(row.retry_count, 1);
  assert.match(String(row.last_error), /skip/i);
});

test("Bug 5 / TC-14: memberships in two surviving orgs skip once, not twice", async () => {
  let deleteCalls = 0;
  const { admin, taskStore } = createMockAdmin({
    tasks: [pendingTask()],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    memberships: [
      { id: "m-purged", user_id: APP_USER_ID, organization_id: ORG_ID, status: "active" },
      { id: "m-b", user_id: APP_USER_ID, organization_id: OTHER_ORG_ID, status: "active" },
      { id: "m-c", user_id: APP_USER_ID, organization_id: THIRD_ORG_ID, status: "pending" },
    ],
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.completed, 1);
  assert.equal(taskStore.get("task-1")!.status, "completed");
});

test("Bug 5 / TC-14: leftover membership in the PURGED org does not protect the user", async () => {
  let deletedId: string | null = null;
  let deleteCalls = 0;
  const { admin, taskStore } = createMockAdmin({
    tasks: [pendingTask()],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    memberships: [
      { id: "m-purged", user_id: APP_USER_ID, organization_id: ORG_ID, status: "active" },
    ],
    deleteUserImpl: async (id) => {
      deleteCalls += 1;
      deletedId = id;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 1);
  assert.equal(deletedId, AUTH_USER_ID);
  assert.equal(result.skipped, 0);
  assert.equal(result.completed, 1);
  assert.equal(result.failed, 0);
  const row = taskStore.get("task-1")!;
  assert.equal(row.status, "completed");
  assert.equal(row.last_error, null);
});

test("Bug 5 / TC-14: another user's membership elsewhere does not protect this user", async () => {
  let deleteCalls = 0;
  const { admin } = createMockAdmin({
    tasks: [pendingTask()],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    memberships: [
      { id: "m-purged", user_id: APP_USER_ID, organization_id: ORG_ID, status: "active" },
      { id: "m-stranger", user_id: "app-user-z", organization_id: OTHER_ORG_ID, status: "active" },
    ],
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 1);
  assert.equal(result.skipped, 0);
  assert.equal(result.completed, 1);
});

test("Bug 5 / TC-14: no memberships at all and not created_by anything → user is deleted", async () => {
  let deleteCalls = 0;
  const { admin, taskStore } = createMockAdmin({
    tasks: [pendingTask()],
    appUsersByAuthId: { [AUTH_USER_ID]: { id: APP_USER_ID } },
    memberships: [],
    deleteUserImpl: async () => {
      deleteCalls += 1;
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.equal(deleteCalls, 1);
  assert.equal(result.skipped, 0);
  assert.equal(result.completed, 1);
  assert.equal(taskStore.get("task-1")!.status, "completed");
});

test("Bug 5 / TC-14: mixed sweep deletes only the unprotected user", async () => {
  const OTHER_AUTH_USER_ID = "auth-user-z";
  const OTHER_APP_USER_ID = "app-user-z";
  const deleted: string[] = [];
  const { admin, taskStore } = createMockAdmin({
    tasks: [
      pendingTask("task-protected"),
      {
        id: "task-unprotected",
        resource_id: OTHER_AUTH_USER_ID,
        status: "pending",
        retry_count: 0,
        max_retries: 3,
      },
    ],
    appUsersByAuthId: {
      [AUTH_USER_ID]: { id: APP_USER_ID },
      [OTHER_AUTH_USER_ID]: { id: OTHER_APP_USER_ID },
    },
    memberships: [
      { id: "m-1", user_id: APP_USER_ID, organization_id: ORG_ID, status: "active" },
      { id: "m-2", user_id: APP_USER_ID, organization_id: OTHER_ORG_ID, status: "deactivated" },
      { id: "m-3", user_id: OTHER_APP_USER_ID, organization_id: ORG_ID, status: "active" },
    ],
    deleteUserImpl: async (id) => {
      deleted.push(id);
      return { error: null };
    },
  });

  const result = await cleanupAuthUsers(ORG_ID, admin);
  assert.deepEqual(deleted, [OTHER_AUTH_USER_ID]);
  assert.equal(result.skipped, 1);
  assert.equal(result.completed, 2);
  assert.equal(result.failed, 0);
  assert.equal(taskStore.get("task-protected")!.status, "completed");
  assert.match(String(taskStore.get("task-protected")!.last_error), /skip/i);
  assert.equal(taskStore.get("task-unprotected")!.status, "completed");
  assert.equal(taskStore.get("task-unprotected")!.last_error, null);
});
