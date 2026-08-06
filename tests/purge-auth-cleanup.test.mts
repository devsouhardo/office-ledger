// tests/purge-auth-cleanup.test.mts

import assert from "node:assert/strict";
import test from "node:test";
import {
  type CleanupAuthTask,
  cleanupAuthUsers,
  type PurgeAuthAdminClient,
  selectRetryableCleanupTasks,
} from "../src/server/services/purge-auth-cleanup.ts";

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const AUTH_USER_ID = "auth-user-y";
const APP_USER_ID = "app-user-y";

type StoreRow = CleanupAuthTask & { last_error?: string | null; completed_at?: string | null };

function createMockAdmin(options: {
  tasks: StoreRow[];
  deleteUserImpl: (id: string) => Promise<{ error: { message: string } | null }>;
  appUsersByAuthId?: Record<string, { id: string }>;
  orgsByCreatorId?: Record<string, { id: string }[]>;
  failUpdateWhenStatus?: string;
}) {
  const taskStore = new Map(options.tasks.map((t) => [t.id, { ...t }]));
  const appUsersByAuthId = options.appUsersByAuthId ?? {};
  const orgsByCreatorId = options.orgsByCreatorId ?? {};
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
              return Promise.resolve({ error: { message: `mock update failure for ${patch.status}` } });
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

  const admin: PurgeAuthAdminClient = {
    from(table: string) {
      if (table === "deletion_cleanup_tasks") return tasksQuery();
      if (table === "app_users") return appUsersQuery();
      if (table === "organizations") return orgsQuery();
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
