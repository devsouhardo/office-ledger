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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import OrgDirectoryCard from "./OrgDirectoryCard";
import OrgProvisionCard from "./OrgProvisionCard";
import { getJson, type OrgRow } from "./org-types";

export default function OrgDirectoryClient() {
  const [organizations, setOrganizations] = useState<OrgRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  const abortRef = useRef<AbortController | null>(null);

  const load = async (term = search) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorText("");
    try {
      const data = await getJson<{ organizations: OrgRow[] }>(
        `/api/superadmin/organizations?search=${encodeURIComponent(term)}&pageSize=50`,
        controller.signal,
      );
      setOrganizations(data.organizations ?? []);
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrorText(error instanceof Error ? error.message : "Failed to load organizations.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    void load("");
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Superadmin"
        title="Organizations"
        description="Browse tenants as profile cards and open a detail dashboard for lifecycle operations."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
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

      <OrgProvisionCard organizations={organizations} onProvisioned={() => void load("")} />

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
                  if (event.key === "Enter") void load(search);
                }}
                placeholder="Search organization or billing email"
              />
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void load(search)}>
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
      </SectionCard>
    </PageContainer>
  );
}
