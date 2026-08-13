import assert from "node:assert/strict";
import test from "node:test";
import {
  subscriptionCancelledTemplate,
  subscriptionEndsInThreeDaysTemplate,
  subscriptionEndsTodayTemplate,
  subscriptionReactivatedTemplate,
} from "../src/server/services/email/templates.ts";

const commonInput = {
  customerName: "Manager",
  organizationName: "Example Office",
  billingUrl: "https://example.com/billing",
};

test("subscription cancellation email explains how to restore access", () => {
  const email = subscriptionCancelledTemplate(commonInput);

  assert.match(email.subject, /cancelled/i);
  assert.match(email.text, /data remains safe/i);
  assert.match(email.text, /purchas(?:e|ing) a new subscription/i);
  assert.match(email.html, /https:\/\/example\.com\/billing/);
});

test("subscription reactivation email confirms restored access and new end date", () => {
  const email = subscriptionReactivatedTemplate({
    ...commonInput,
    currentPeriodEnd: "2026-07-29T00:00:00.000Z",
  });

  assert.match(email.subject, /active again/i);
  assert.match(email.text, /access has been restored/i);
  assert.match(email.text, /Jul 29, 2026/);
  assert.match(email.html, /https:\/\/example\.com\/billing/);
});

test("subscription end email uses the plan's seven-day grace period everywhere", () => {
  const email = subscriptionEndsTodayTemplate({
    ...commonInput,
    currentPeriodEnd: "2026-08-06T12:00:00.000Z",
    graceEndsAt: "2026-08-13T12:00:00.000Z",
    gracePeriodSeconds: 7 * 24 * 60 * 60,
  });

  for (const copy of [email.subject, email.html, email.text]) {
    assert.match(copy, /7-day grace period/i);
    assert.doesNotMatch(copy, /3-day grace period/i);
  }
});

test("subscription lifecycle copy reflects the actual time remaining", () => {
  const endingSoon = subscriptionEndsInThreeDaysTemplate({
    ...commonInput,
    currentPeriodEnd: "2026-08-16T12:00:00.000Z",
    now: "2026-08-13T12:35:00.000Z",
  });
  assert.match(endingSoon.text, /ends within 3 days \(Aug 16, 2026\)/i);
  assert.doesNotMatch(endingSoon.text, /ends today/i);

  const alreadyEnded = subscriptionEndsTodayTemplate({
    ...commonInput,
    currentPeriodEnd: "2026-08-13T12:00:00.000Z",
    graceEndsAt: "2026-08-16T12:00:00.000Z",
    gracePeriodSeconds: 3 * 24 * 60 * 60,
    now: "2026-08-13T12:35:00.000Z",
  });
  for (const copy of [alreadyEnded.subject, alreadyEnded.html, alreadyEnded.text]) {
    assert.match(copy, /has ended/i);
    assert.doesNotMatch(copy, /ends today/i);
  }
});
