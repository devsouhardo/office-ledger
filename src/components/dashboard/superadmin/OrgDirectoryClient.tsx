// src/components/dashboard/superadmin/OrgDirectoryClient.tsx
"use client";

import { RefreshCw, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  EmptyState,
  PageContainer,
  PageHeader,
  ResponsiveGrid,
  SectionCard,
} from "@/components/app/ui";
import { PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import OrgDirectoryCard from "./OrgDirectoryCard";
import OrgProvisionCard from "./OrgProvisionCard";
import {
  buildOrganizationsUrl,
  clampPageToTotal,
  DEFAULT_DIRECTORY_QUERY,
  type DirectoryPagination,
  type DirectoryQuery,
  withPage,
  withPageSize,
  withSearch,
} from "./org-directory-state";
import { getJson, type OrgRow } from "./org-types";

export default function OrgDirectoryClient() {
  const [organizations, setOrganizations] = useState<OrgRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [query, setQuery] = useState<DirectoryQuery>(DEFAULT_DIRECTORY_QUERY);
  const [pagination, setPagination] = useState<DirectoryPagination | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const load = async (currentQuery: DirectoryQuery) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorText("");
    try {
      const data = await getJson<{ organizations: OrgRow[]; pagination: DirectoryPagination }>(
        buildOrganizationsUrl(currentQuery),
        controller.signal,
      );
      setOrganizations(data.organizations ?? []);
      setPagination(data.pagination);

      // Requested page fell past the end (rows were purged since the last load).
      // Re-point the query; the [query] effect refetches. clampPageToTotal returns
      // null on its own output, so this cannot loop.
      const corrected = clampPageToTotal(currentQuery, data.pagination);
      if (corrected !== null) setQuery(corrected);
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorText(error instanceof Error ? error.message : "Failed to load organizations.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    void load(query);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Superadmin"
        title="Organizations"
        description="Browse tenants as profile cards and open a detail dashboard for lifecycle operations."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load(query)} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {errorText ? (
        <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          {errorText}
        </div>
      ) : null}

      <OrgProvisionCard
        organizations={organizations}
        onProvisioned={() => setQuery({ ...DEFAULT_DIRECTORY_QUERY })}
      />

      <SectionCard
        title="Tenant directory"
        description="Search by organization name or billing email."
        action={
          <div className="flex w-full gap-2 sm:w-[24rem]">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
              <Input
                className="pl-8"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") setQuery(withSearch(query, search));
                }}
                placeholder="Search organization or billing email"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQuery(withSearch(query, search))}
            >
              Search
            </Button>
          </div>
        }
      >
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-52 w-full rounded-xl" />
            ))}
          </div>
        ) : organizations.length === 0 ? (
          <EmptyState
            title="No organizations found"
            description="Change the search term or provision a workspace."
          />
        ) : (
          <ResponsiveGrid cols={{ default: 1, sm: 2, lg: 3 }} gap="lg">
            {organizations.map((org) => (
              <OrgDirectoryCard key={org.id} org={org} />
            ))}
          </ResponsiveGrid>
        )}
        {pagination ? (
          <PaginationControls
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            totalPages={pagination.totalPages}
            busy={loading}
            onPageChange={(nextPage) => setQuery(withPage(query, nextPage))}
            onPageSizeChange={(nextPageSize) => setQuery(withPageSize(query, nextPageSize))}
          />
        ) : null}
      </SectionCard>
    </PageContainer>
  );
}
