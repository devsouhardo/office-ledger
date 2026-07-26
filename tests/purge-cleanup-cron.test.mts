// tests/purge-cleanup-cron.test.mts

import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import type {
  CleanupAuthTask,
  PurgeAuthAdminClient,
} from "../src/server/services/purge-auth-cleanup.ts";
import {
  cronAuthorized,
  handlePurgeCleanupCron,
  organizationIdsWithRetryableTasks,
} from "../src/server/services/purge-cleanup-cron.ts";

const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const AUTH_USER = "auth-user-1";

type StoreRow = CleanupAuthTask & { last_error?: string | null; completed_at?: string | null };

function createMockAdmin(tasks: StoreRow[]) {
  const taskStore = new Map(tasks.map((t) => [t.id, { ...t }]));
  let deleteCalls = 0;

  function tasksQuery() {
    const state: { statusIn?: string[]; orgId?: string } = {};

    function filtered() {
      return [...taskStore.values()].filter((t) => {
        if (state.orgId && t.organization_id !== state.orgId) return false;
        if (state.statusIn && !state.statusIn.includes(t.status)) return false;
        return true;
      });
    }

    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: string) {
        if (col === "organization_id") state.orgId = val;
        return builder;
      },
      in(_col: string, vals: string[]) {
        state.statusIn = vals;
        return {
          limit() {
            return Promise.resolve({ data: filtered(), error: null });
          },
          // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
          then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
            return Promise.resolve({ data: filtered(), error: null }).then(resolve, reject);
          },
        };
      },
      update(patch: Record<string, unknown>) {
        return {
          eq(_col: string, id: string) {
            const row = taskStore.get(id);
            if (row) Object.assign(row, patch);
            return Promise.resolve({ error: null });
          },
        };
      },
    };
    return builder;
  }

  function emptyQuery() {
    const builder: any = {
      select() {
        return builder;
      },
      eq() {
        return builder;
      },
      maybeSingle() {
        return Promise.resolve({ data: null, error: null });
      },
    };
    return builder;
  }

  const admin: PurgeAuthAdminClient = {
    from(table: string) {
      if (table === "deletion_cleanup_tasks") return tasksQuery();
      if (table === "app_users" || table === "organizations") return emptyQuery();
      throw new Error(`unexpected table ${table}`);
    },
    auth: {
      admin: {
        async deleteUser() {
          deleteCalls += 1;
          return { error: null };
        },
      },
    },
  };

  return { admin, taskStore, getDeleteCalls: () => deleteCalls };
}

function reqWithAuth(secret: string | null) {
  const headers = new Headers();
  if (secret) headers.set("authorization", `Bearer ${secret}`);
  return new NextRequest("http://localhost/api/cron/purge-cleanup", { headers });
}

test("organizationIdsWithRetryableTasks returns distinct orgs under max_retries", () => {
  const ids = organizationIdsWithRetryableTasks([
    {
      id: "1",
      resource_id: "a",
      status: "pending",
      retry_count: 0,
      max_retries: 3,
      organization_id: ORG_A,
    },
    {
      id: "2",
      resource_id: "b",
      status: "failed",
      retry_count: 1,
      max_retries: 3,
      organization_id: ORG_A,
    },
    {
      id: "3",
      resource_id: "c",
      status: "failed",
      retry_count: 3,
      max_retries: 3,
      organization_id: ORG_B,
    },
    {
      id: "4",
      resource_id: "d",
      status: "pending",
      retry_count: 0,
      max_retries: 3,
      organization_id: ORG_B,
    },
  ]);
  assert.deepEqual(ids.sort(), [ORG_A, ORG_B].sort());
});

test("cronAuthorized rejects when CRON_SECRET is missing", () => {
  const prev = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const result = cronAuthorized(reqWithAuth("anything"));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 500);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});

test("cronAuthorized rejects unauthorized bearer token", () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "expected-secret";
  try {
    const result = cronAuthorized(reqWithAuth("wrong"));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 401);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});

test("handlePurgeCleanupCron rejects unauthorized requests", async () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "expected-secret";
  try {
    const { admin } = createMockAdmin([]);
    const response = await handlePurgeCleanupCron(reqWithAuth(null), admin);
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.match(body.error, /Unauthorized/i);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});

test("handlePurgeCleanupCron processes orgs with pending/failed tasks", async () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "expected-secret";
  try {
    const { admin, taskStore, getDeleteCalls } = createMockAdmin([
      {
        id: "task-1",
        resource_id: AUTH_USER,
        status: "failed",
        retry_count: 1,
        max_retries: 3,
        organization_id: ORG_A,
        last_error: "temporary",
      },
      {
        id: "task-2",
        resource_id: "auth-user-2",
        status: "pending",
        retry_count: 0,
        max_retries: 3,
        organization_id: ORG_B,
      },
    ]);

    const response = await handlePurgeCleanupCron(reqWithAuth("expected-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.organizationsProcessed, 2);
    assert.equal(getDeleteCalls(), 2);
    assert.equal(taskStore.get("task-1")!.status, "completed");
    assert.equal(taskStore.get("task-2")!.status, "completed");
    assert.equal(body.results.length, 2);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});

test("handlePurgeCleanupCron skips exhausted failed tasks", async () => {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "expected-secret";
  try {
    const { admin, getDeleteCalls } = createMockAdmin([
      {
        id: "task-1",
        resource_id: AUTH_USER,
        status: "failed",
        retry_count: 3,
        max_retries: 3,
        organization_id: ORG_A,
      },
    ]);

    const response = await handlePurgeCleanupCron(reqWithAuth("expected-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.organizationsProcessed, 0);
    assert.equal(getDeleteCalls(), 0);
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
});
