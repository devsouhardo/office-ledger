import assert from "node:assert/strict";
import test from "node:test";
import { clearUserRecordsCache, loadUserRecords } from "../src/server/services/user-records.ts";

const APP_USER = {
  id: "u1",
  auth_user_id: "auth-1",
  active_membership_id: "m1",
  full_name: "Owner",
  phone: "1",
};
const MEMBERSHIP = {
  id: "m1",
  user_id: "u1",
  organization_id: "o1",
  location_id: "l1",
  role: "manager",
  status: "active",
};

// Minimal stand-in for the PostgREST builder: every filter returns `this`, and the
// terminal maybeSingle() resolves with whatever the table was seeded with.
function fakeAdmin(rows: Record<string, any>) {
  const calls: string[] = [];
  const builder = (table: string) => {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: rows[table] ?? null, error: null }),
    };
    return chain;
  };
  return {
    calls,
    from(table: string) {
      calls.push(table);
      return builder(table);
    },
  };
}

test("loadUserRecords assembles the context from app_users, memberships, organizations, locations", async () => {
  clearUserRecordsCache();
  const admin = fakeAdmin({
    app_users: APP_USER,
    memberships: MEMBERSHIP,
    organizations: { id: "o1" },
    locations: { id: "l1" },
  });
  const result = await loadUserRecords("auth-1", true, admin);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.records.appUser, APP_USER);
  assert.deepEqual(result.records.membership, MEMBERSHIP);
  assert.deepEqual(result.records.organization, { id: "o1" });
  assert.deepEqual(result.records.location, { id: "l1" });
});

test("a second call is served from cache — no further queries", async () => {
  clearUserRecordsCache();
  const admin = fakeAdmin({
    app_users: APP_USER,
    memberships: MEMBERSHIP,
    organizations: { id: "o1" },
    locations: { id: "l1" },
  });

  await loadUserRecords("auth-1", true, admin);
  const queries = admin.calls.length;
  assert.ok(queries > 0);

  const cached = await loadUserRecords("auth-1", true, admin);
  assert.equal(admin.calls.length, queries, "cache hit must not touch the database");
  assert.equal(cached.ok && cached.records.appUser?.id, "u1");
});

test("clearUserRecordsCache forces the next call to re-read (role changes must not go stale)", async () => {
  clearUserRecordsCache();
  const admin = fakeAdmin({
    app_users: APP_USER,
    memberships: MEMBERSHIP,
    organizations: { id: "o1" },
    locations: { id: "l1" },
  });

  await loadUserRecords("auth-1", true, admin);
  const queries = admin.calls.length;

  clearUserRecordsCache();
  await loadUserRecords("auth-1", true, admin);
  assert.ok(admin.calls.length > queries, "invalidated entry must be re-fetched");
});

test("includePending is part of the cache key", async () => {
  clearUserRecordsCache();
  const admin = fakeAdmin({
    app_users: APP_USER,
    memberships: MEMBERSHIP,
    organizations: { id: "o1" },
    locations: { id: "l1" },
  });

  await loadUserRecords("auth-1", true, admin);
  const queries = admin.calls.length;
  await loadUserRecords("auth-1", false, admin);
  assert.ok(
    admin.calls.length > queries,
    "the active-only variant must not reuse the pending entry",
  );
});

test("a query error is reported instead of being cached", async () => {
  clearUserRecordsCache();
  const admin = {
    calls: [] as string[],
    from(table: string) {
      this.calls.push(table);
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: null, error: { message: "boom" } }),
      };
      return chain;
    },
  };

  const result = await loadUserRecords("auth-1", true, admin);
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.error, "boom");

  await loadUserRecords("auth-1", true, admin);
  assert.ok(admin.calls.length > 1, "a failed load must not be cached");
});

// A read that starts before a mutation can finish after it. If it writes its own
// already-stale snapshot into the cache, clearUserRecordsCache() is defeated and the
// stale record survives for the whole TTL -- e.g. an employee stays "pending" for 30s
// after their join request was approved.
function gatedAdmin(rows: Record<string, any>, gate: Promise<void>) {
  return {
    from(table: string) {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          await gate;
          return { data: rows[table] ?? null, error: null };
        },
      };
      return chain;
    },
  };
}

test("a read in flight across clearUserRecordsCache() must not repopulate the stale entry", async () => {
  clearUserRecordsCache();

  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const stale = gatedAdmin(
    {
      app_users: APP_USER,
      memberships: { ...MEMBERSHIP, status: "pending" },
      organizations: { id: "o1" },
      locations: { id: "l1" },
    },
    gate,
  );

  // Read starts and stalls mid-flight, holding the pre-approval rows.
  const inFlight = loadUserRecords("auth-1", true, stale);

  // The approval commits and invalidates the cache while that read is still open.
  clearUserRecordsCache();

  release();
  await inFlight;

  const fresh = fakeAdmin({
    app_users: APP_USER,
    memberships: { ...MEMBERSHIP, status: "active" },
    organizations: { id: "o1" },
    locations: { id: "l1" },
  });
  const after = await loadUserRecords("auth-1", true, fresh);

  assert.equal(after.ok, true);
  assert.equal(
    after.ok && after.records.membership?.status,
    "active",
    "the in-flight read must not have re-cached the pre-approval membership",
  );
});
