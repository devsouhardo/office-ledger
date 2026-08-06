// tests/billing-activate-subscription.test.mts
// Issue #138 — a wrongful suspension (by the cron, or a superadmin) must not survive a
// successful payment: activateSubscription must clear a stale platform_status="suspended"
// flag, since isOrganizationBillingActive() short-circuits on it before ever looking at the
// (now valid) subscription row.

import assert from "node:assert/strict";
import test from "node:test";
import { activateSubscription, type BillingAdminClient } from "../src/server/services/billing.ts";
import { GRACE_EXPIRED_SUSPENSION_REASON } from "../src/server/services/subscription-lifecycle.ts";

type AnyRecord = Record<string, any>;

const PLAN = {
  id: "plan-workspace-monthly",
  code: "workspace_monthly",
  interval_unit: "month",
  interval_count: 1,
  grace_period_seconds: 3 * 24 * 60 * 60,
};

function createMockAdmin(seed: {
  organizations: AnyRecord[];
  subscriptions?: AnyRecord[];
  plans?: AnyRecord[];
  onSubscriptionRead?: () => void;
}) {
  const organizationsStore = new Map(seed.organizations.map((o) => [o.id, { ...o }]));
  const subscriptionsStore = new Map((seed.subscriptions ?? []).map((s) => [s.id, { ...s }]));
  const plansStore = new Map((seed.plans ?? [PLAN]).map((p) => [p.id, { ...p }]));
  let organizationUpdateCount = 0;
  let subscriptionUpdateAttemptCount = 0;

  function organizationsQuery() {
    const state: { filters: Array<(row: AnyRecord) => boolean>; updatePatch?: AnyRecord } = {
      filters: [],
    };
    const builder: any = {
      update(patch: AnyRecord) {
        state.updatePatch = patch;
        return builder;
      },
      eq(col: string, val: unknown) {
        state.filters.push((row) => row[col] === val);
        return builder;
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        if (state.updatePatch) {
          organizationUpdateCount += 1;
          const matches = [...organizationsStore.values()].filter((row) =>
            state.filters.every((f) => f(row)),
          );
          for (const row of matches) Object.assign(row, state.updatePatch);
          resolve({ data: null, error: null });
          return;
        }
        resolve({ data: [...organizationsStore.values()], error: null });
      },
    };
    return builder;
  }

  function subscriptionsQuery() {
    const state: {
      filters: Array<(row: AnyRecord) => boolean>;
      wantSingle: boolean;
      upsertPayload?: AnyRecord;
      onConflict?: string;
      updatePayload?: AnyRecord;
    } = { filters: [], wantSingle: false };
    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: unknown) {
        state.filters.push((row) => row[col] === val);
        return builder;
      },
      is(col: string, val: unknown) {
        state.filters.push((row) => (row[col] ?? null) === val);
        return builder;
      },
      maybeSingle() {
        state.wantSingle = true;
        return builder;
      },
      single() {
        state.wantSingle = true;
        return builder;
      },
      upsert(payload: AnyRecord, opts?: { onConflict?: string }) {
        state.upsertPayload = payload;
        state.onConflict = opts?.onConflict ?? "id";
        return builder;
      },
      update(payload: AnyRecord) {
        state.updatePayload = payload;
        subscriptionUpdateAttemptCount += 1;
        return builder;
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        if (state.upsertPayload) {
          const conflictCol = state.onConflict!;
          const payload = state.upsertPayload;
          let row = [...subscriptionsStore.values()].find(
            (r) => r[conflictCol] === payload[conflictCol],
          );
          if (row) {
            Object.assign(row, payload);
          } else {
            row = { id: `sub-generated-${subscriptionsStore.size + 1}`, ...payload };
            subscriptionsStore.set(row.id, row);
          }
          resolve({ data: { ...row }, error: null });
          return;
        }
        if (state.updatePayload) {
          const matches = [...subscriptionsStore.values()].filter((row) =>
            state.filters.every((f) => f(row)),
          );
          for (const row of matches) Object.assign(row, state.updatePayload);
          const resultRows = matches.map((r) => ({ ...r }));
          resolve({
            data: state.wantSingle ? (resultRows[0] ?? null) : resultRows,
            error: null,
          });
          return;
        }
        const rows = [...subscriptionsStore.values()].filter((row) =>
          state.filters.every((f) => f(row)),
        );
        // Return copies to match real Supabase behavior: a snapshot of the row at
        // query time, not a live reference to the store entry (which a subsequent
        // upsert could mutate in-place).
        resolve({
          data: state.wantSingle ? (rows[0] ? { ...rows[0] } : null) : rows.map((r) => ({ ...r })),
          error: null,
        });
        seed.onSubscriptionRead?.();
      },
    };
    return builder;
  }

  function plansQuery() {
    const state: { idEq?: string } = {};
    const builder: any = {
      select() {
        return builder;
      },
      eq(col: string, val: string) {
        if (col === "id") state.idEq = val;
        return builder;
      },
      maybeSingle() {
        const row = state.idEq ? (plansStore.get(state.idEq) ?? null) : null;
        return Promise.resolve({ data: row ? { ...row } : null, error: null });
      },
    };
    return builder;
  }

  const admin: BillingAdminClient = {
    from(table: string) {
      if (table === "organizations") return organizationsQuery();
      if (table === "organization_subscriptions") return subscriptionsQuery();
      if (table === "billing_plans") return plansQuery();
      throw new Error(`unexpected table ${table}`);
    },
  };

  return {
    admin,
    organizationsStore,
    subscriptionsStore,
    getOrganizationUpdateCount: () => organizationUpdateCount,
    getSubscriptionUpdateAttemptCount: () => subscriptionUpdateAttemptCount,
  };
}

test("Issue #138 fix 5.2: activateSubscription clears a stale suspended platform_status", async () => {
  const organization = {
    id: "org-x",
    platform_status: "suspended",
    suspended_at: "2026-07-20T00:00:00.000Z",
    suspended_by_user_id: null,
    suspension_reason: GRACE_EXPIRED_SUSPENSION_REASON,
  };
  const staleSubscription = {
    id: "sub-x",
    organization_id: "org-x",
    plan_id: PLAN.id,
    status: "active",
    current_period_end: "2026-07-01T00:00:00.000Z",
    latest_transaction_id: "old-txn",
  };
  const { admin, organizationsStore } = createMockAdmin({
    organizations: [organization],
    subscriptions: [staleSubscription],
  });

  const transaction = { id: "txn-new", organization_id: "org-x", plan_id: PLAN.id };
  const result = await activateSubscription(transaction, PLAN, admin);

  assert.equal(result.subscription.status, "active");
  const updatedOrg = organizationsStore.get("org-x")!;
  assert.equal(
    updatedOrg.platform_status,
    "active",
    "a valid payment must clear the suspended flag",
  );
  assert.equal(updatedOrg.suspended_at, null);
  assert.equal(updatedOrg.suspended_by_user_id, null);
  assert.equal(updatedOrg.suspension_reason, null);
});

test("activateSubscription does not touch a purging organization row", async () => {
  const organization = {
    id: "org-y",
    platform_status: "purging",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const { admin, organizationsStore } = createMockAdmin({ organizations: [organization] });

  const transaction = { id: "txn-y", organization_id: "org-y", plan_id: PLAN.id };
  await activateSubscription(transaction, PLAN, admin);

  assert.equal(
    organizationsStore.get("org-y")!.platform_status,
    "purging",
    "a purging org must not be reactivated by a payment",
  );
});

test("activateSubscription is a no-op on organizations when platform_status is already active", async () => {
  const organization = {
    id: "org-z",
    platform_status: "active",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const { admin, organizationsStore } = createMockAdmin({ organizations: [organization] });

  const transaction = { id: "txn-z", organization_id: "org-z", plan_id: PLAN.id };
  await activateSubscription(transaction, PLAN, admin);

  assert.deepEqual(
    organizationsStore.get("org-z"),
    organization,
    "no fields should change on an already-active organization",
  );
});

test("first-time subscriber: getOrganizationSubscription returns null — subscription is created from scratch", async () => {
  const organization = {
    id: "org-new",
    platform_status: "active",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const { admin, subscriptionsStore } = createMockAdmin({
    organizations: [organization],
    subscriptions: [],
  });

  const transaction = { id: "txn-new", organization_id: "org-new", plan_id: PLAN.id };
  const result = await activateSubscription(transaction, PLAN, admin);

  assert.equal(result.subscription.status, "active");
  assert.equal(result.subscription.organization_id, "org-new");
  assert.equal(result.subscription.plan_id, PLAN.id);
  assert.equal(result.wasCancelled, false, "first-time subscriber was never cancelled");
  // Verify the subscription was inserted (not just updated).
  const sub = [...subscriptionsStore.values()].find((s) => s.organization_id === "org-new");
  assert.ok(sub, "a new subscription row must be created for a first-time subscriber");
});

test("wasCancelled is true when the previous subscription had status cancelled", async () => {
  const cancelledSubscription = {
    id: "sub-cancelled",
    organization_id: "org-cancelled",
    plan_id: PLAN.id,
    status: "cancelled",
    current_period_end: "2026-07-01T00:00:00.000Z",
  };
  const organization = {
    id: "org-cancelled",
    platform_status: "active",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const { admin } = createMockAdmin({
    organizations: [organization],
    subscriptions: [cancelledSubscription],
  });

  const transaction = { id: "txn-cancelled", organization_id: "org-cancelled", plan_id: PLAN.id };
  const result = await activateSubscription(transaction, PLAN, admin);

  assert.equal(
    result.wasCancelled,
    true,
    "wasCancelled must be true when the prior subscription was cancelled",
  );
  assert.equal(result.subscription.status, "active");
});

test("a superadmin suspension survives a payment — only the billing cron's own suspension is cleared", async () => {
  const organization = {
    id: "org-abuse",
    platform_status: "suspended",
    suspended_at: "2026-07-20T00:00:00.000Z",
    suspended_by_user_id: "superadmin-1",
    suspension_reason: "Fraudulent chargebacks under investigation.",
  };
  const { admin, organizationsStore } = createMockAdmin({ organizations: [organization] });

  const transaction = { id: "txn-abuse", organization_id: "org-abuse", plan_id: PLAN.id };
  await activateSubscription(transaction, PLAN, admin);

  assert.deepEqual(
    organizationsStore.get("org-abuse"),
    organization,
    "paying must not lift a suspension a superadmin applied",
  );
});

test("activateSubscription does not touch a deleted organization row", async () => {
  const organization = {
    id: "org-deleted",
    platform_status: "deleted",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const { admin, organizationsStore } = createMockAdmin({ organizations: [organization] });

  const transaction = { id: "txn-deleted", organization_id: "org-deleted", plan_id: PLAN.id };
  await activateSubscription(transaction, PLAN, admin);

  assert.equal(
    organizationsStore.get("org-deleted")!.platform_status,
    "deleted",
    "a deleted org must not be reactivated by a payment",
  );
});

test("Issue #137: a concurrent activation that wins the race forces a retry from the FRESH period end", async () => {
  const organization = {
    id: "org-race",
    platform_status: "active",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  const staleSubscription = {
    id: "sub-race",
    organization_id: "org-race",
    plan_id: PLAN.id,
    status: "active",
    current_period_start: "2027-06-01T00:00:00.000Z",
    current_period_end: "2027-07-01T00:00:00.000Z",
    latest_transaction_id: "txn-old",
  };
  let firstRead = true;
  const { admin, subscriptionsStore, getSubscriptionUpdateAttemptCount } = createMockAdmin({
    organizations: [organization],
    subscriptions: [staleSubscription],
    onSubscriptionRead: () => {
      if (!firstRead) return;
      firstRead = false;
      // Simulate a concurrent activateSubscription call winning the race between our
      // read and our write: by the time we try to write, it already advanced the row
      // to a LATER period end.
      const row = subscriptionsStore.get("sub-race")!;
      row.current_period_start = "2027-07-01T00:00:00.000Z";
      row.current_period_end = "2027-08-01T00:00:00.000Z";
      row.latest_transaction_id = "txn-concurrent-winner";
    },
  });

  const transaction = { id: "txn-race", organization_id: "org-race", plan_id: PLAN.id };
  const result = await activateSubscription(transaction, PLAN, admin);

  assert.equal(
    getSubscriptionUpdateAttemptCount(),
    2,
    "the first conditional update must lose the race before a second attempt succeeds",
  );
  assert.equal(
    result.subscription.current_period_end,
    "2027-09-01T00:00:00.000Z",
    "the final write must extend one period past the FRESH period end, not the stale one first read",
  );
});

test("Issue #136: re-activating the SAME transaction is idempotent and never grants a second period", async () => {
  const organization = {
    id: "org-idem",
    platform_status: "active",
    suspended_at: null,
    suspended_by_user_id: null,
    suspension_reason: null,
  };
  // The subscription already records this exact transaction: a prior callback (or the
  // #136 reconcile path) activated it. A concurrent reconcile for the same tran_id must
  // not extend the period again — one payment buys exactly one period.
  const activatedSubscription = {
    id: "sub-idem",
    organization_id: "org-idem",
    plan_id: PLAN.id,
    status: "active",
    current_period_start: "2027-06-01T00:00:00.000Z",
    current_period_end: "2027-07-01T00:00:00.000Z",
    latest_transaction_id: "txn-paid",
  };
  const { admin, subscriptionsStore, getSubscriptionUpdateAttemptCount } = createMockAdmin({
    organizations: [organization],
    subscriptions: [activatedSubscription],
  });

  const transaction = { id: "txn-paid", organization_id: "org-idem", plan_id: PLAN.id };
  const result = await activateSubscription(transaction, PLAN, admin);

  assert.equal(
    getSubscriptionUpdateAttemptCount(),
    0,
    "an already-activated transaction must not write the subscription again",
  );
  assert.equal(
    result.subscription.current_period_end,
    "2027-07-01T00:00:00.000Z",
    "the period must be unchanged — a second activation of one payment would double the grant",
  );
  assert.equal(subscriptionsStore.get("sub-idem")!.current_period_end, "2027-07-01T00:00:00.000Z");
});
