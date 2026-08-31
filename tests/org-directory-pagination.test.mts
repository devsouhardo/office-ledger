// tests/org-directory-pagination.test.mts

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOrganizationsUrl,
  clampPageToTotal,
  DEFAULT_DIRECTORY_QUERY,
  type DirectoryPagination,
  type DirectoryQuery,
  withPage,
  withPageSize,
  withSearch,
} from "../src/components/dashboard/superadmin/org-directory-state.ts";

// ─── frozen factories: no shared mutable fixtures ────────────

function query(overrides: Partial<DirectoryQuery> = {}): DirectoryQuery {
  return Object.freeze({ search: "", page: 1, pageSize: 20, ...overrides });
}

function pagination(overrides: Partial<DirectoryPagination> = {}): DirectoryPagination {
  return Object.freeze({ page: 1, pageSize: 20, totalItems: 0, totalPages: 1, ...overrides });
}

function parse(url: string) {
  return new URL(url, "http://x").searchParams;
}

function snapshot(value: DirectoryQuery): DirectoryQuery {
  return JSON.parse(JSON.stringify(value)) as DirectoryQuery;
}

// ─── defaults ────────────────────────────────────────────────

// Page-size options are owned by PaginationControls (MANAGER_REPORT_PAGE_SIZES);
// this module only has to survive whatever size that dropdown hands it.
const UI_PAGE_SIZES = Object.freeze([10, 20, 50]);

test("DEFAULT_DIRECTORY_QUERY starts on page 1 with a size the pager can offer", () => {
  assert.equal(DEFAULT_DIRECTORY_QUERY.page, 1);
  assert.equal(DEFAULT_DIRECTORY_QUERY.search, "");
  assert.ok(Number.isInteger(DEFAULT_DIRECTORY_QUERY.pageSize));
  assert.ok(DEFAULT_DIRECTORY_QUERY.pageSize > 0);
  assert.ok(UI_PAGE_SIZES.includes(DEFAULT_DIRECTORY_QUERY.pageSize));
});

test("DEFAULT_DIRECTORY_QUERY is frozen so its shared reference cannot be mutated", () => {
  assert.ok(Object.isFrozen(DEFAULT_DIRECTORY_QUERY));
});

// ─── Bug 2: the URL must carry page ──────────────────────────

test("Bug 2: buildOrganizationsUrl includes page, pageSize and search", () => {
  const params = parse(buildOrganizationsUrl(query({ search: "acme", page: 3, pageSize: 50 })));
  assert.equal(params.get("page"), "3");
  assert.equal(params.get("pageSize"), "50");
  assert.equal(params.get("search"), "acme");
});

test("Bug 2: buildOrganizationsUrl targets the superadmin organizations endpoint", () => {
  const url = new URL(buildOrganizationsUrl(query()), "http://x");
  assert.equal(url.pathname, "/api/superadmin/organizations");
});

test("buildOrganizationsUrl round-trips a hostile search term", () => {
  const term = "a&b=c#d+e f Ünïcødé";
  const params = parse(buildOrganizationsUrl(query({ search: term, page: 2 })));
  assert.equal(params.get("search"), term);
  assert.equal(params.get("page"), "2");
});

test("buildOrganizationsUrl stays well-formed with an empty search", () => {
  const url = buildOrganizationsUrl(query({ search: "", page: 1 }));
  const params = parse(url);
  assert.equal(params.get("search"), "");
  assert.equal(params.get("page"), "1");
  assert.doesNotThrow(() => new URL(url, "http://x"));
});

test("buildOrganizationsUrl does not mutate its input and is referentially transparent", () => {
  const input = query({ search: "acme", page: 4, pageSize: 50 });
  const before = snapshot(input);
  const first = buildOrganizationsUrl(input);
  const second = buildOrganizationsUrl(input);
  assert.deepEqual(input, before);
  assert.equal(first, second);
});

// ─── withSearch ──────────────────────────────────────────────

test("withSearch resets page to 1", () => {
  assert.equal(withSearch(query({ page: 7, pageSize: 50 }), "acme").page, 1);
});

test("withSearch stores the term verbatim (no trimming, no case folding)", () => {
  const next = withSearch(query(), "  Acme Corp  ");
  assert.equal(next.search, "  Acme Corp  ");
});

test("withSearch preserves pageSize", () => {
  assert.equal(withSearch(query({ page: 7, pageSize: 50 }), "acme").pageSize, 50);
});

test("withSearch is immutable and referentially transparent", () => {
  const input = query({ search: "old", page: 7, pageSize: 50 });
  const before = snapshot(input);
  const first = withSearch(input, "new");
  const second = withSearch(input, "new");
  assert.deepEqual(input, before);
  assert.notEqual(first, input);
  assert.notEqual(first, second);
  assert.deepEqual(first, second);
});

// ─── withPage ────────────────────────────────────────────────

test("withPage accepts a valid page and preserves search and pageSize", () => {
  const next = withPage(query({ search: "acme", page: 1, pageSize: 50 }), 4);
  assert.deepEqual(next, { search: "acme", page: 4, pageSize: 50 });
});

for (const [label, value] of [
  ["zero", 0],
  ["negative", -3],
  ["NaN", Number.NaN],
  ["Infinity", Number.POSITIVE_INFINITY],
  ["-Infinity", Number.NEGATIVE_INFINITY],
] as const) {
  test(`withPage clamps ${label} to page 1`, () => {
    assert.equal(withPage(query({ page: 5 }), value).page, 1);
  });
}

test("withPage floors a fractional page then clamps to a minimum of 1", () => {
  assert.equal(withPage(query({ page: 5 }), 1.5).page, 1);
  assert.equal(withPage(query({ page: 5 }), 2.9).page, 2);
  assert.equal(withPage(query({ page: 5 }), 0.5).page, 1);
});

test("withPage is immutable and referentially transparent", () => {
  const input = query({ search: "acme", page: 2, pageSize: 50 });
  const before = snapshot(input);
  const first = withPage(input, 9);
  const second = withPage(input, 9);
  assert.deepEqual(input, before);
  assert.notEqual(first, input);
  assert.notEqual(first, second);
  assert.deepEqual(first, second);
});

// ─── withPageSize ────────────────────────────────────────────

test("withPageSize resets page to 1", () => {
  assert.equal(withPageSize(query({ page: 7, pageSize: 20 }), 100).page, 1);
});

test("withPageSize applies the new size and preserves search", () => {
  const next = withPageSize(query({ search: "acme", page: 7, pageSize: 20 }), 50);
  assert.deepEqual(next, { search: "acme", page: 1, pageSize: 50 });
});

for (const [label, value] of [
  ["zero", 0],
  ["negative", -10],
  ["fractional", 0.5],
  ["NaN", Number.NaN],
  ["Infinity", Number.POSITIVE_INFINITY],
] as const) {
  test(`withPageSize rejects a ${label} size and keeps the previous pageSize`, () => {
    const next = withPageSize(query({ search: "acme", page: 7, pageSize: 50 }), value);
    assert.equal(next.pageSize, 50);
    assert.equal(next.page, 1);
    assert.equal(parse(buildOrganizationsUrl(next)).get("pageSize"), "50");
  });
}

test("withPageSize clamps above the server cap of 100", () => {
  assert.equal(withPageSize(query({ pageSize: 20 }), 5_000).pageSize, 100);
});

test("withPageSize is immutable and referentially transparent", () => {
  const input = query({ search: "acme", page: 7, pageSize: 20 });
  const before = snapshot(input);
  const first = withPageSize(input, 50);
  const second = withPageSize(input, 50);
  assert.deepEqual(input, before);
  assert.notEqual(first, input);
  assert.notEqual(first, second);
  assert.deepEqual(first, second);
});

// ─── clampPageToTotal ────────────────────────────────────────

test("clampPageToTotal corrects a page past the end of the result set", () => {
  const next = clampPageToTotal(
    query({ search: "acme", page: 3, pageSize: 20 }),
    pagination({ page: 3, pageSize: 20, totalItems: 25, totalPages: 2 }),
  );
  assert.deepEqual(next, { search: "acme", page: 2, pageSize: 20 });
});

test("clampPageToTotal returns null when the page is in range", () => {
  assert.equal(
    clampPageToTotal(
      query({ page: 2, pageSize: 20 }),
      pagination({ page: 2, pageSize: 20, totalItems: 45, totalPages: 3 }),
    ),
    null,
  );
});

test("clampPageToTotal returns null for an empty result set (no refetch loop)", () => {
  assert.equal(
    clampPageToTotal(
      query({ search: "nomatch", page: 1, pageSize: 20 }),
      pagination({ page: 1, pageSize: 20, totalItems: 0, totalPages: 1 }),
    ),
    null,
  );
});

test("clampPageToTotal returns null on an empty result set even from a later page", () => {
  assert.equal(
    clampPageToTotal(
      query({ search: "nomatch", page: 5, pageSize: 20 }),
      pagination({ page: 5, pageSize: 20, totalItems: 0, totalPages: 1 }),
    ),
    null,
  );
});

test("clampPageToTotal is loop-safe: correcting its own output yields null", () => {
  const start = query({ search: "acme", page: 9, pageSize: 20 });
  const meta = pagination({ page: 9, pageSize: 20, totalItems: 25, totalPages: 2 });
  const corrected = clampPageToTotal(start, meta);
  assert.notEqual(corrected, null);
  assert.equal(clampPageToTotal(corrected as DirectoryQuery, meta), null);
});

test("clampPageToTotal does not mutate its input and is referentially transparent", () => {
  const input = query({ search: "acme", page: 3, pageSize: 20 });
  const before = snapshot(input);
  const meta = pagination({ page: 3, pageSize: 20, totalItems: 25, totalPages: 2 });
  const first = clampPageToTotal(input, meta);
  const second = clampPageToTotal(input, meta);
  assert.deepEqual(input, before);
  assert.notEqual(first, input);
  assert.deepEqual(first, second);
});

// ─── property-style round trip ───────────────────────────────

test("property: buildOrganizationsUrl(withPage(q, n)) parses back to exactly n", () => {
  for (const pageSize of UI_PAGE_SIZES) {
    for (const term of ["", "acme", "a&b=c#d e"]) {
      for (let n = 1; n <= 200; n += 1) {
        const url = buildOrganizationsUrl(withPage(query({ search: term, pageSize }), n));
        const params = parse(url);
        assert.equal(params.get("page"), String(n), `page ${n} @ size ${pageSize}`);
        assert.equal(params.get("pageSize"), String(pageSize));
        assert.equal(params.get("search"), term);
      }
    }
  }
});

// ─── gaps closed after adversarial review ────────────────────

test("withSearch clears the term when given an empty string", () => {
  // A conditional `term === "" ? query.search : term` passed the original suite and
  // made the full directory unreachable once a search had been run.
  const next = withSearch(query({ search: "acme", page: 4 }), "");
  assert.equal(next.search, "");
  assert.equal(next.page, 1);
  assert.equal(parse(buildOrganizationsUrl(next)).get("search"), "");
});

test("withPage has no hidden upper ceiling", () => {
  // A `Math.min(page, 200)` cap passed the original property loop (n <= 200) and
  // reintroduced the very bug this module exists to fix, just further out.
  for (const n of [201, 1_000, 10_000, 999_999]) {
    assert.equal(withPage(query(), n).page, n);
    assert.equal(parse(buildOrganizationsUrl(withPage(query(), n))).get("page"), String(n));
  }
});

test("clampPageToTotal keeps the query's own pageSize, not the response's", () => {
  const corrected = clampPageToTotal(
    query({ page: 9, pageSize: 50 }),
    pagination({ page: 9, pageSize: 20, totalItems: 60, totalPages: 3 }),
  );
  assert.deepEqual(corrected, { search: "", page: 3, pageSize: 50 });
});
