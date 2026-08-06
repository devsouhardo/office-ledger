import assert from "node:assert/strict";
import test from "node:test";
import { tooLongField } from "../src/server/services/supabase-domain.ts";

test("fields under the cap pass", () => {
  assert.equal(tooLongField({ description: "a".repeat(5000) }), null);
  assert.equal(tooLongField({ title: "a".repeat(200) }), null);
  assert.equal(tooLongField({}), null);
});

test("a field over the default cap is named in the error", () => {
  const result = tooLongField({ description: "a".repeat(5001) });
  assert.equal(result, "description is too long (max 5000 characters).");
});

test("per-field caps beat the default", () => {
  assert.equal(
    tooLongField({ title: "a".repeat(201) }),
    "title is too long (max 200 characters).",
  );
  assert.equal(tooLongField({ title: "a".repeat(5000) }), "title is too long (max 200 characters).");
  assert.equal(
    tooLongField({ phone: "1".repeat(33) }),
    "phone is too long (max 32 characters).",
  );
  assert.equal(tooLongField({ phone: "1".repeat(32) }), null);
});

test("non-string values are ignored", () => {
  assert.equal(tooLongField({ count: 999999, active: true, tags: ["a".repeat(9999)] }), null);
});

test("whitespace is trimmed before measuring", () => {
  assert.equal(tooLongField({ title: `  ${"a".repeat(200)}  ` }), null);
});

test("non-object bodies are ignored", () => {
  assert.equal(tooLongField(null), null);
  assert.equal(tooLongField("a".repeat(9999)), null);
  assert.equal(tooLongField(undefined), null);
});
