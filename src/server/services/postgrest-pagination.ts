export const POSTGREST_PAGE_SIZE = 1000;

type PostgrestError = { message: string } | null;

export type PostgrestPage<T> = {
  data: T[] | null;
  error: PostgrestError;
};

export async function loadAllPostgrestRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PostgrestPage<T>>,
  pageSize = POSTGREST_PAGE_SIZE,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("PostgREST page size must be a positive integer.");
  }
  const rows: T[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export async function filterPostgrestPage<T>(input: {
  fetchPage: (from: number, to: number) => PromiseLike<PostgrestPage<T>>;
  matches: (rows: T[]) => PromiseLike<boolean[]>;
  from: number;
  to: number;
  pageSize?: number;
}): Promise<{ rows: T[]; totalItems: number }> {
  const pageSize = input.pageSize ?? POSTGREST_PAGE_SIZE;
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("PostgREST page size must be a positive integer.");
  }
  const selected: T[] = [];
  let totalItems = 0;

  for (let pageFrom = 0; ; pageFrom += pageSize) {
    const { data, error } = await input.fetchPage(pageFrom, pageFrom + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    const matches = await input.matches(page);
    if (matches.length !== page.length) {
      throw new Error("PostgREST page filter returned a mismatched result length.");
    }

    page.forEach((row, index) => {
      if (!matches[index]) return;
      if (totalItems >= input.from && totalItems <= input.to) selected.push(row);
      totalItems += 1;
    });

    if (page.length < pageSize) return { rows: selected, totalItems };
  }
}
