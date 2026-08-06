// tests/subscription-email-cron.test.mts
// Issue #138 — cron suspends an organization mid-payment (TOCTOU race).
//
// These tests always inject a fake admin client, so `handleSubscriptionEmailCron`
// never touches real Supabase. We additionally clear the Supabase/service-role env
// vars up front so that if the (non-DI) email-sending side effect inside
// sendLifecycleEmail ever runs, it fails fast and offline instead of attempting a
// real network call — it's caught by the cron's own try/catch either way, and
// suspension logic never depends on whether the email send succeeded.
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  handleSubscriptionEmailCron,
  type SubscriptionCronAdminClient,
} from "../src/server/services/subscription-email-cron.ts";
import { DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS } from "../src/server/services/subscription-lifecycle.ts";

type AnyRecord = Record<string, any>;

const GRACE_MS = DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS * 1000;

// Every real subscription row references a real billing plan (activateSubscription
// always sets plan_id from a resolved plan), so tests seed one too rather than
// relying on the grace-period default fallback for a null plan.
const PLAN = {
  id: "plan-workspace-monthly",
  grace_period_seconds: DEFAULT_SUBSCRIPTION_GRACE_PERIOD_SECONDS,
};

function isoOffsetFromNow(ms: number) {
  return new Date(Date.now() + ms).toISOString();
}

/**
 * Builds a fake Supabase admin client seeded with organizations/subscriptions.
 *
 * `snapshotSubscriptions` is what the cron's initial broad SELECT sees (frozen, as
 * if captured at cron startup). `liveSubscriptions` (defaults to the same rows) is
 * what a fresh by-id re-read sees — set it differently from the snapshot to
 * simulate a payment callback renewing the subscription while the cron loop runs.
 */
function createMockAdmin(seed: {
  snapshotSubscriptions: AnyRecord[];
  liveSubscriptions?: AnyRecord[];
  organizations: AnyRecord[];
  plans?: AnyRecord[];
  owners?: AnyRecord[];
  onOrganizationsLoaded?: () => void;
  /** Fires after each by-id subscription re-read (freshShutdownSubscriptionOrNull). */
  onAfterSubscriptionFreshRead?: (
    liveSubscriptions: Map<string, AnyRecord>,
    organizations: Map<string, AnyRecord>,
    readCount: number,
  ) => void;
  /** Fires immediately before an organizations UPDATE is applied. */
  onBeforeOrganizationUpdate?: (organizations: Map<string, AnyRecord>) => void;
}) {
  const snapshotSubscriptions = seed.snapshotSubscriptions.map((s) => ({ ...s }));
  const liveSubscriptionsStore = new Map(
    (seed.liveSubscriptions ?? seed.snapshotSubscriptions).map((s) => [s.id, { ...s }]),
  );
  const organizationsStore = new Map(seed.organizations.map((o) => [o.id, { ...o }]));
  const plansStore = new Map((seed.plans ?? []).map((p) => [p.id, { ...p }]));
  const ownersStore = new Map((seed.owners ?? []).map((u) => [u.id, { ...u }]));
  const paymentEvents: AnyRecord[] = [];
  const subscriptionRanges: Array<[number, number]> = [];
  let subscriptionFreshReadCount = 0;

  function subscriptionsQuery() {
    const state: {
      statusEq?: string;
      notNullCol?: string;
      idEq?: string;
      range?: [number, number];
      updatePatch?: AnyRecord;
    } = {};
    const builder: any = {
      select() {
        return builder;
      },
      update(patch: AnyRecord) {
        state.updatePatch = patch;
        return builder;
      },
      eq(col: string, val: string) {
        if (col === "status") state.statusEq = val;
        if (col === "id") state.idEq = val;
        return builder;
      },
      not(col: string) {
        state.notNullCol = col;
        return builder;
      },
      order() {
        return builder;
      },
      range(from: number, to: number) {
        state.range = [from, to];
        subscriptionRanges.push([from, to]);
        return builder;
      },
      maybeSingle() {
        const row = state.idEq ? (liveSubscriptionsStore.get(state.idEq) ?? null) : null;
        return Promise.resolve({ data: row ? { ...row } : null, error: null }).then((result) => {
          if (state.idEq) {
            subscriptionFreshReadCount += 1;
            seed.onAfterSubscriptionFreshRead?.(
              liveSubscriptionsStore,
              organizationsStore,
              subscriptionFreshReadCount,
            );
          }
          return result;
        });
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        if (state.updatePatch) {
          const matches = [...liveSubscriptionsStore.values()].filter(
            (row) =>
              (!state.idEq || row.id === state.idEq) &&
              (!state.statusEq || row.status === state.statusEq),
          );
          for (const row of matches) Object.assign(row, state.updatePatch);
          return resolve({ data: matches.map((row) => ({ id: row.id })), error: null });
        }
        let rows = snapshotSubscriptions;
        if (state.statusEq) rows = rows.filter((r) => r.status === state.statusEq);
        if (state.notNullCol) rows = rows.filter((r) => r[state.notNullCol!] != null);
        if (state.range) rows = rows.slice(state.range[0], state.range[1] + 1);
        resolve({ data: rows.map((r) => ({ ...r })), error: null });
      },
    };
    return builder;
  }

  function idListQuery(store: Map<string, AnyRecord>, onLoaded?: () => void) {
    const state: { ids?: string[] } = {};
    const builder: any = {
      select() {
        return builder;
      },
      in(_col: string, ids: string[]) {
        state.ids = ids;
        return builder;
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        onLoaded?.();
        const rows = (state.ids ?? [])
          .map((id) => store.get(id))
          .filter(Boolean)
          .map((r) => ({ ...r }));
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  }

  function organizationsQuery() {
    const state: {
      ids?: string[];
      updatePatch?: AnyRecord;
      updateFilters: Array<(row: AnyRecord) => boolean>;
    } = { updateFilters: [] };

    function applyUpdate() {
      seed.onBeforeOrganizationUpdate?.(organizationsStore);
      const matches = [...organizationsStore.values()].filter((row) =>
        state.updateFilters.every((f) => f(row)),
      );
      for (const row of matches) Object.assign(row, state.updatePatch);
      return matches.map((row) => ({ id: row.id }));
    }

    const builder: any = {
      select() {
        // After update(...).eq(...).select("id") — return matched rows (Supabase style).
        if (state.updatePatch) {
          return {
            // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
            then(resolve: (v: unknown) => void) {
              resolve({ data: applyUpdate(), error: null });
            },
          };
        }
        return builder;
      },
      in(_col: string, ids: string[]) {
        state.ids = ids;
        return builder;
      },
      update(patch: AnyRecord) {
        state.updatePatch = patch;
        return builder;
      },
      eq(col: string, val: string) {
        if (state.updatePatch) {
          // Accumulate filters for the UPDATE path (supports chained .eq calls
          // like .eq("id", id).eq("platform_status", "active")).
          state.updateFilters.push((row) => row[col] === val);
          return builder;
        }
        return builder;
      },
      // biome-ignore lint/suspicious/noThenProperty: mocks Supabase PostgrestBuilder, which is intentionally thenable
      then(resolve: (v: unknown) => void) {
        if (state.updatePatch) {
          // Await without .select() — still apply filters (legacy / pre-fix path).
          applyUpdate();
          return resolve({ error: null });
        }
        seed.onOrganizationsLoaded?.();
        const rows = (state.ids ?? [])
          .map((id) => organizationsStore.get(id))
          .filter(Boolean)
          .map((r) => ({ ...r }));
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  }

  function paymentEventsQuery() {
    return {
      insert(row: AnyRecord) {
        paymentEvents.push({ ...row });
        return Promise.resolve({ error: null });
      },
    };
  }

  const admin: SubscriptionCronAdminClient = {
    from(table: string) {
      if (table === "organization_subscriptions") return subscriptionsQuery();
      if (table === "billing_plans") return idListQuery(plansStore);
      if (table === "organizations") return organizationsQuery();
      if (table === "app_users") return idListQuery(ownersStore);
      if (table === "payment_events") return paymentEventsQuery();
      throw new Error(`unexpected table ${table}`);
    },
  };

  return {
    admin,
    organizationsStore,
    liveSubscriptionsStore,
    paymentEvents,
    subscriptionRanges,
  };
}

function reqWithAuth(secret: string | null) {
  const headers = new Headers();
  if (secret) headers.set("authorization", `Bearer ${secret}`);
  return new NextRequest("http://localhost/api/cron/subscription-emails", { headers });
}

function withCronSecret<T>(fn: () => Promise<T>): Promise<T> {
  const prev = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "test-cron-secret";
  return fn().finally(() => {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  });
}

test("handleSubscriptionEmailCron rejects unauthorized requests", async () => {
  await withCronSecret(async () => {
    const { admin } = createMockAdmin({ snapshotSubscriptions: [], organizations: [] });
    const response = await handleSubscriptionEmailCron(reqWithAuth(null), admin);
    assert.equal(response.status, 401);
  });
});

test("regression baseline: a genuinely expired subscription (never renewed) is suspended", async () => {
  await withCronSecret(async () => {
    const subscription = {
      id: "sub-a",
      organization_id: "org-a",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)), // grace + 1h ago
      latest_transaction_id: null,
    };
    const organization = {
      id: "org-a",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org A",
    };

    const { admin, organizationsStore, liveSubscriptionsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [subscription],
      organizations: [organization],
      plans: [PLAN],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(
      body.summary.suspended,
      1,
      "a never-renewed, past-grace subscription must still be suspended",
    );
    assert.equal(organizationsStore.get("org-a")!.platform_status, "suspended");
    assert.equal(liveSubscriptionsStore.get("sub-a")!.status, "cancelled");
    assert.ok(
      paymentEvents.some(
        (e) =>
          e.organization_id === "org-a" && e.event_type === "subscription.grace_expired_suspended",
      ),
      "expected a grace_expired_suspended audit event",
    );
  });
});

test("active subscription scan paginates past the first 1000 rows", async () => {
  await withCronSecret(async () => {
    const subscriptions = Array.from({ length: 1001 }, (_, index) => ({
      id: `sub-page-${String(index).padStart(4, "0")}`,
      organization_id: `org-page-${String(index).padStart(4, "0")}`,
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(30 * 24 * 60 * 60 * 1000),
      latest_transaction_id: null,
    }));
    const organizations = subscriptions.map((subscription) => ({
      id: subscription.organization_id,
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: subscription.organization_id,
    }));
    const { admin, subscriptionRanges } = createMockAdmin({
      snapshotSubscriptions: subscriptions,
      organizations,
      plans: [PLAN],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.summary.scanned, 1001);
    assert.deepEqual(subscriptionRanges, [
      [0, 999],
      [1000, 1999],
    ]);
  });
});

test("Issue #138 TOCTOU: a subscription renewed between the cron snapshot and the suspend point must not be suspended", async () => {
  await withCronSecret(async () => {
    const staleSubscription = {
      id: "sub-b",
      organization_id: "org-b",
      plan_id: PLAN.id,
      status: "active",
      // What the cron's SELECT saw at startup: already past grace.
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    const renewedSubscription = {
      ...staleSubscription,
      // What a concurrent payment callback (activateSubscription) wrote to the row
      // before this loop iteration reached it: pushed 30 days into the future.
      current_period_end: isoOffsetFromNow(30 * 24 * 60 * 60 * 1000),
      latest_transaction_id: "txn-renewal",
    };
    const organization = {
      id: "org-b",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org B",
    };

    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [staleSubscription],
      liveSubscriptions: [renewedSubscription],
      organizations: [organization],
      plans: [PLAN],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(
      body.summary.suspended,
      0,
      "a subscription renewed mid-run must not be counted as suspended",
    );
    assert.equal(
      organizationsStore.get("org-b")!.platform_status,
      "active",
      "the organization must not be flipped to suspended once payment has already renewed the subscription",
    );
    assert.ok(
      !paymentEvents.some(
        (e) =>
          e.organization_id === "org-b" && e.event_type === "subscription.grace_expired_suspended",
      ),
      "no suspension audit event should be recorded for a renewed subscription",
    );
  });
});

test("idempotency: an already-suspended organization is not suspended again and gets no duplicate audit event", async () => {
  await withCronSecret(async () => {
    const subscription = {
      id: "sub-c",
      organization_id: "org-c",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    // Simulates yesterday's cron run having already suspended this org.
    const organization = {
      id: "org-c",
      platform_status: "suspended",
      created_by_user_id: null,
      billing_email: null,
      name: "Org C",
    };

    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [subscription],
      organizations: [organization],
      plans: [PLAN],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(
      body.summary.suspended,
      0,
      "an already-suspended org must not be re-counted as newly suspended",
    );
    assert.equal(organizationsStore.get("org-c")!.platform_status, "suspended");
    assert.equal(
      paymentEvents.filter(
        (e) =>
          e.organization_id === "org-c" && e.event_type === "subscription.grace_expired_suspended",
      ).length,
      0,
      "re-suspending an already-suspended org must not record a duplicate audit event",
    );
  });
});

test("fresh re-read returns null (subscription row deleted) — must not suspend", async () => {
  await withCronSecret(async () => {
    const staleSubscription = {
      id: "sub-e",
      organization_id: "org-e",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    // liveSubscriptions is empty: the fresh re-read returns null (row deleted mid-run).
    const organization = {
      id: "org-e",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org E",
    };

    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [staleSubscription],
      liveSubscriptions: [],
      organizations: [organization],
      plans: [PLAN],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.summary.suspended, 0, "a vanished subscription must not trigger suspension");
    assert.equal(organizationsStore.get("org-e")!.platform_status, "active");
    assert.ok(
      !paymentEvents.some(
        (e) =>
          e.organization_id === "org-e" && e.event_type === "subscription.grace_expired_suspended",
      ),
      "no suspension audit event when the subscription row disappeared",
    );
  });
});

test("email failure during shutdown does not prevent suspension", async () => {
  await withCronSecret(async () => {
    const subscription = {
      id: "sub-f",
      organization_id: "org-f",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    // owner with no billing_email on the org forces sendLifecycleEmail to throw
    const organization = {
      id: "org-f",
      platform_status: "active",
      created_by_user_id: "owner-f",
      billing_email: null,
      name: "Org F",
    };

    const { admin, organizationsStore } = createMockAdmin({
      snapshotSubscriptions: [subscription],
      organizations: [organization],
      plans: [PLAN],
      owners: [],
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.summary.failed >= 1, true, "email failure should be counted");
    assert.equal(
      body.summary.suspended,
      1,
      "suspension must proceed even when the email send fails",
    );
    assert.equal(organizationsStore.get("org-f")!.platform_status, "suspended");
  });
});

test("Issue #138 fix 5.4: a fresh clock per iteration catches a subscription that crosses into shutdown during a long cron run", async (t) => {
  await withCronSecret(async () => {
    const start = new Date("2026-07-26T00:00:00.000Z").getTime();
    t.mock.timers.enable({ apis: ["Date"], now: start });
    try {
      const subscription = {
        id: "sub-d",
        organization_id: "org-d",
        plan_id: PLAN.id,
        status: "active",
        // At `start`, this is one day past period end but still inside the 3-day grace
        // window — not yet a shutdown event.
        current_period_end: new Date(start - 24 * 60 * 60 * 1000).toISOString(),
        latest_transaction_id: null,
      };
      const organization = {
        id: "org-d",
        platform_status: "active",
        created_by_user_id: null,
        billing_email: null,
        name: "Org D",
      };

      const { admin, organizationsStore } = createMockAdmin({
        snapshotSubscriptions: [subscription],
        organizations: [organization],
        plans: [PLAN],
        // Models real time elapsing while the cron processes earlier subscriptions in a
        // long-running batch: by the time this org's row is batch-loaded, 3 days have
        // passed and the grace window has now lapsed.
        onOrganizationsLoaded: () => t.mock.timers.tick(3 * 24 * 60 * 60 * 1000),
      });

      const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
      assert.equal(response.status, 200);
      const body = await response.json();

      assert.equal(
        body.summary.suspended,
        1,
        "a subscription that crosses into its grace deadline mid-run must be caught by a fresh clock, not missed by a frozen one",
      );
      assert.equal(organizationsStore.get("org-d")!.platform_status, "suspended");
    } finally {
      t.mock.timers.reset();
    }
  });
});

// ---------------------------------------------------------------------------
// Remaining #138 races (tests written first — expect RED until production fixes)
// ---------------------------------------------------------------------------

test("remaining: 0-row suspend UPDATE must not count as suspended or write an audit event", async () => {
  await withCronSecret(async () => {
    const subscription = {
      id: "sub-zero",
      organization_id: "org-zero",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    // In-memory snapshot says active (so the early in-memory skip does not fire).
    // Immediately before the UPDATE, the live DB row flips away from "active", so
    // .eq("platform_status", "active") matches zero rows — PostgREST still returns
    // error: null. The bug is treating that as a successful suspension.
    const organization = {
      id: "org-zero",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org Zero",
    };

    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [subscription],
      organizations: [organization],
      plans: [PLAN],
      onBeforeOrganizationUpdate: (orgs) => {
        const row = orgs.get("org-zero");
        if (row) row.platform_status = "purging";
      },
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.summary.suspended, 0, "a 0-row suspend UPDATE must not increment suspended");
    assert.equal(
      organizationsStore.get("org-zero")!.platform_status,
      "purging",
      "must not overwrite a non-active status",
    );
    assert.equal(
      paymentEvents.filter(
        (e) =>
          e.organization_id === "org-zero" &&
          e.event_type === "subscription.grace_expired_suspended",
      ).length,
      0,
      "must not record a grace_expired_suspended audit event when no row was updated",
    );
  });
});

test("remaining: subscription renewed between fresh re-read and suspend write must not suspend", async () => {
  await withCronSecret(async () => {
    const expired = {
      id: "sub-race",
      organization_id: "org-race",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    const organization = {
      id: "org-race",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org Race",
    };

    // First fresh re-read still sees expired (so Fix 5.1 proceeds). Immediately after
    // that read returns, a concurrent payment renews the live row. Without a second
    // verify at the mutation point, the cron still suspends — permanent lockout if
    // activateSubscription already ran (clear-suspended was a no-op while still active).
    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [expired],
      liveSubscriptions: [expired],
      organizations: [organization],
      plans: [PLAN],
      onAfterSubscriptionFreshRead: (liveSubs, _orgs, readCount) => {
        if (readCount === 1) {
          liveSubs.set("sub-race", {
            ...expired,
            current_period_end: isoOffsetFromNow(30 * 24 * 60 * 60 * 1000),
            latest_transaction_id: "txn-mid-window",
          });
        }
      },
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(
      body.summary.suspended,
      0,
      "renew between re-read and write must not count as suspended",
    );
    assert.equal(
      organizationsStore.get("org-race")!.platform_status,
      "active",
      "org must stay active when payment renewed after the first fresh re-read",
    );
    assert.ok(
      !paymentEvents.some(
        (e) =>
          e.organization_id === "org-race" &&
          e.event_type === "subscription.grace_expired_suspended",
      ),
      "no suspension audit when payment won the re-read→write window",
    );
  });
});

test("e2e workflow: payment renews after first re-read — cron must not lock out the paying org", async () => {
  // End-to-end for the remaining race: cron snapshot (expired) → first fresh re-read
  // (still expired) → payment-shaped mutation (renew period_end; org still active) →
  // suspend attempt. Customer must remain unlocked.
  await withCronSecret(async () => {
    const expired = {
      id: "sub-e2e",
      organization_id: "org-e2e",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: "txn-old",
    };
    const organization = {
      id: "org-e2e",
      platform_status: "active",
      suspended_at: null,
      suspended_by_user_id: null,
      suspension_reason: null,
      created_by_user_id: null,
      billing_email: "owner@example.com",
      name: "Org E2E",
    };

    const { admin, organizationsStore, liveSubscriptionsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [expired],
      liveSubscriptions: [expired],
      organizations: [organization],
      plans: [PLAN],
      onAfterSubscriptionFreshRead: (liveSubs, orgs, readCount) => {
        if (readCount !== 1) return;
        // Mimic activateSubscription after a validated payment in the narrow window:
        // push period_end into the future; clear-suspended is a no-op while still active.
        liveSubs.set("sub-e2e", {
          ...expired,
          current_period_end: isoOffsetFromNow(30 * 24 * 60 * 60 * 1000),
          latest_transaction_id: "txn-paid",
          status: "active",
        });
        const org = orgs.get("org-e2e");
        if (org?.platform_status === "suspended") {
          Object.assign(org, {
            platform_status: "active",
            suspended_at: null,
            suspended_by_user_id: null,
            suspension_reason: null,
          });
        }
      },
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.summary.suspended, 0);
    assert.equal(organizationsStore.get("org-e2e")!.platform_status, "active");
    assert.ok(
      new Date(liveSubscriptionsStore.get("sub-e2e")!.current_period_end).getTime() > Date.now(),
      "payment renewal must remain on the live subscription row",
    );
    assert.ok(
      !paymentEvents.some(
        (e) =>
          e.organization_id === "org-e2e" &&
          e.event_type === "subscription.grace_expired_suspended",
      ),
    );
  });
});

test("e2e workflow: concurrent status change makes suspend UPDATE match 0 rows — no lockout audit", async () => {
  // Snapshot org is active; between re-read and write another actor moves the org
  // out of "active" (e.g. purge started). Suspend guard matches nothing — must not
  // invent a successful suspension.
  await withCronSecret(async () => {
    const subscription = {
      id: "sub-e2e-zero",
      organization_id: "org-e2e-zero",
      plan_id: PLAN.id,
      status: "active",
      current_period_end: isoOffsetFromNow(-(GRACE_MS + 60 * 60 * 1000)),
      latest_transaction_id: null,
    };
    const organization = {
      id: "org-e2e-zero",
      platform_status: "active",
      created_by_user_id: null,
      billing_email: null,
      name: "Org E2E Zero",
    };

    const { admin, organizationsStore, paymentEvents } = createMockAdmin({
      snapshotSubscriptions: [subscription],
      organizations: [organization],
      plans: [PLAN],
      onBeforeOrganizationUpdate: (orgs) => {
        const row = orgs.get("org-e2e-zero");
        if (row) row.platform_status = "purging";
      },
    });

    const response = await handleSubscriptionEmailCron(reqWithAuth("test-cron-secret"), admin);
    assert.equal(response.status, 200);
    const body = await response.json();

    assert.equal(body.ok, true);
    assert.equal(body.summary.suspended, 0);
    assert.equal(organizationsStore.get("org-e2e-zero")!.platform_status, "purging");
    assert.equal(
      paymentEvents.filter(
        (e) =>
          e.organization_id === "org-e2e-zero" &&
          e.event_type === "subscription.grace_expired_suspended",
      ).length,
      0,
    );
  });
});
