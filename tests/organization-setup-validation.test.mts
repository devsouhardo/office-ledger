import assert from "node:assert/strict";
import test from "node:test";
import {
  formatList,
  isValidEmail,
  normalizeEmail,
  sanitizeScheduledBreaks,
} from "../src/server/services/supabase-domain.ts";

test("isValidEmail accepts real addresses and rejects junk", () => {
  for (const ok of ["a@b.co", "Owner@Company.com", " user@host.io "])
    assert.equal(isValidEmail(ok), true, ok);
  for (const bad of ["", "no-at", "a@b", "a@@b.co", "a b@c.co", null, undefined])
    assert.equal(isValidEmail(bad), false, String(bad));
});

test("formatList reads naturally for 1, 2, and 3+ items", () => {
  assert.equal(formatList(["company name"]), "company name");
  assert.equal(formatList(["billing email", "office address"]), "billing email and office address");
  assert.equal(
    formatList(["company name", "billing email", "office address"]),
    "company name, billing email, and office address",
  );
});

test("blank billing email falls back to the account email (the || guard, not ??)", () => {
  // Mirrors handleSetupOrganization: an empty form field must resolve to the account email.
  const resolve = (formValue: unknown, accountEmail: string) =>
    normalizeEmail(formValue) || normalizeEmail(accountEmail);
  assert.equal(resolve("", "owner@acme.com"), "owner@acme.com");
  assert.equal(resolve("   ", "owner@acme.com"), "owner@acme.com");
  assert.equal(resolve("billing@acme.com", "owner@acme.com"), "billing@acme.com");
});

test("sanitizeScheduledBreaks keeps valid rows and drops the rest", () => {
  assert.deepEqual(sanitizeScheduledBreaks("nope"), []);
  assert.deepEqual(sanitizeScheduledBreaks(undefined), []);
  const good = { id: "b1", name: "Lunch", start: "13:00", end: "13:30", category: "lunch" };
  assert.deepEqual(sanitizeScheduledBreaks([good]), [good]);
  // bad time and bad category are dropped; the valid one survives.
  const cleaned = sanitizeScheduledBreaks([
    good,
    { id: "x", name: "n", start: "99:99", end: "13:30", category: "lunch" },
    { id: "y", name: "n", start: "13:00", end: "13:30", category: "bogus" },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].id, "b1");
});

test("sanitizeScheduledBreaks fills a missing id and prayer name default", () => {
  const [row] = sanitizeScheduledBreaks([
    { name: "", start: "13:00", end: "13:30", category: "prayer" },
  ]);
  assert.ok(row.id && String(row.id).length > 0);
  assert.equal(row.name, "Prayer time");
});
