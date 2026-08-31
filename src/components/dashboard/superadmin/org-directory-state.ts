export type DirectoryQuery = {
  search: string;
  page: number;
  pageSize: number;
};

export type DirectoryPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

// Frozen: this object is the shared initial state, so an accidental mutation
// would leak across every mount. Page-size options belong to PaginationControls.
export const DEFAULT_DIRECTORY_QUERY: DirectoryQuery = Object.freeze({
  search: "",
  page: 1,
  pageSize: 20,
});

export function buildOrganizationsUrl(query: DirectoryQuery): string {
  const params = new URLSearchParams();
  params.set("page", String(query.page));
  params.set("pageSize", String(query.pageSize));
  params.set("search", query.search);
  return `/api/superadmin/organizations?${params.toString()}`;
}

export function withSearch(query: DirectoryQuery, term: string): DirectoryQuery {
  return {
    search: term,
    page: 1,
    pageSize: query.pageSize,
  };
}

export function withPage(query: DirectoryQuery, page: number): DirectoryQuery {
  const floored = Math.floor(page);
  const clamped = Math.max(1, floored);
  const valid = Number.isFinite(clamped) ? clamped : 1;
  return {
    search: query.search,
    page: valid,
    pageSize: query.pageSize,
  };
}

export function withPageSize(query: DirectoryQuery, pageSize: number): DirectoryQuery {
  const isValid = Number.isInteger(pageSize) && pageSize > 0;
  const newSize = isValid ? Math.min(pageSize, 100) : query.pageSize;
  return {
    search: query.search,
    page: 1,
    pageSize: newSize,
  };
}

export function clampPageToTotal(
  query: DirectoryQuery,
  pagination: DirectoryPagination,
): DirectoryQuery | null {
  if (pagination.totalItems === 0) {
    return null;
  }
  if (query.page > pagination.totalPages) {
    return {
      search: query.search,
      page: pagination.totalPages,
      pageSize: query.pageSize,
    };
  }
  return null;
}
