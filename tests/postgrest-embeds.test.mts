import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function listTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listTsFiles(full);
    return entry.name.endsWith(".ts") ? [full] : [];
  });
}

// memberships and app_users hold foreign keys to each other, so PostgREST can't
// resolve an embed between them and 500s the whole request (issue #205). Fetch
// by id and join in code instead — see getMembershipsForLocation.
test("no PostgREST embed of app_users", () => {
  const offenders = listTsFiles("src").flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /\.select\(\s*["'`][^"'`]*\bapp_users\s*\(/.test(line))
      .map(({ n, line }) => `${file}:${n}  ${line.trim()}`),
  );

  assert.deepEqual(offenders, [], `Embedded app_users — PostgREST will 500:\n${offenders.join("\n")}`);
});
