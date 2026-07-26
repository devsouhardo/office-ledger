import assert from "node:assert/strict";
import test from "node:test";
import {
  graceEndsAt,
  lifecycleIdempotencyKey,
  subscriptionLifecycleEvents,
} from "../src/server/services/subscription-lifecycle.ts";

const subscription = {
  id: "sub_123",
  status: "active",
  current_period_end: "2026-07-10T00:00:00.000Z",
};

test("subscription lifecycle sends a warning three days before period end", () => {
  assert.deepEqual(
    subscriptionLifecycleEvents(subscription, new Date("2026-07-07T04:00:00.000Z")),
    ["subscription_ends_in_3_days"],
  );
});

test("subscription lifecycle sends a final-day warning on period end date", () => {
  assert.deepEqual(
    subscriptionLifecycleEvents(subscription, new Date("2026-07-10T04:00:00.000Z")),
    ["subscription_ends_today"],
  );
});

test("subscription lifecycle sends shutdown after the grace period ends", () => {
  assert.deepEqual(
    subscriptionLifecycleEvents(subscription, new Date("2026-07-13T04:00:00.000Z")),
    ["subscription_shutdown"],
  );
});

test("subscription lifecycle ignores inactive or malformed subscriptions", () => {
  assert.deepEqual(
    subscriptionLifecycleEvents(
      { ...subscription, status: "cancelled" },
      new Date("2026-07-07T04:00:00.000Z"),
    ),
    [],
  );
  assert.deepEqual(
    subscriptionLifecycleEvents(
      { ...subscription, current_period_end: null },
      new Date("2026-07-07T04:00:00.000Z"),
    ),
    [],
  );
});

test("subscription lifecycle idempotency key is stable for a billing period", () => {
  assert.equal(
    lifecycleIdempotencyKey("subscription_ends_today", subscription),
    "subscription_ends_today:sub_123:2026-07-10",
  );
  assert.equal(graceEndsAt(subscription.current_period_end), "2026-07-13T00:00:00.000Z");
});

test("subscription lifecycle supports a 5 minute test plan with 2 minute grace", () => {
  const testSubscription = {
    id: "sub_test",
    status: "active",
    current_period_end: "2026-07-10T10:05:00.000Z",
    reminder_before_seconds: 60,
    grace_period_seconds: 120,
  };

  assert.deepEqual(
    subscriptionLifecycleEvents(testSubscription, new Date("2026-07-10T10:03:59.000Z")),
    [],
  );
  assert.deepEqual(
    subscriptionLifecycleEvents(testSubscription, new Date("2026-07-10T10:04:00.000Z")),
    ["subscription_ends_in_3_days"],
  );
  assert.deepEqual(
    subscriptionLifecycleEvents(testSubscription, new Date("2026-07-10T10:05:00.000Z")),
    ["subscription_ends_today"],
  );
  assert.deepEqual(
    subscriptionLifecycleEvents(testSubscription, new Date("2026-07-10T10:07:00.000Z")),
    ["subscription_shutdown"],
  );
  assert.equal(
    graceEndsAt(testSubscription.current_period_end, testSubscription.grace_period_seconds),
    "2026-07-10T10:07:00.000Z",
  );
});
