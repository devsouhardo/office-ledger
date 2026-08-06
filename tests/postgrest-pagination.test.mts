import assert from "node:assert/strict";
import test from "node:test";
import {
  filterPostgrestPage,
  loadAllPostgrestRows,
} from "../src/server/services/postgrest-pagination.ts";

const rows = Array.from({ length: 2_405 }, (_, id) => ({ id, matches: id % 3 === 0 }));

function fetchRows(from: number, to: number) {
  return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
}

test("loads every PostgREST range beyond the default 1000-row cap", async () => {
  const loaded = await loadAllPostgrestRows(fetchRows);

  assert.equal(loaded.length, 2_405);
  assert.equal(loaded.at(-1)?.id, 2_404);
});

test("computed filters return correct later pages and totals beyond 1000 rows", async () => {
  const result = await filterPostgrestPage({
    fetchPage: fetchRows,
    matches: async (page) => page.map((row) => row.matches),
    from: 700,
    to: 709,
    pageSize: 200,
  });

  assert.equal(result.totalItems, 802);
  assert.deepEqual(
    result.rows.map((row) => row.id),
    [2100, 2103, 2106, 2109, 2112, 2115, 2118, 2121, 2124, 2127],
  );
});

test("pagination surfaces PostgREST errors instead of returning partial totals", async () => {
  await assert.rejects(
    () =>
      loadAllPostgrestRows((from) =>
        Promise.resolve(
          from === 0
            ? { data: rows.slice(0, 1000), error: null }
            : { data: null, error: { message: "range failed" } },
        ),
      ),
    /range failed/,
  );
});
