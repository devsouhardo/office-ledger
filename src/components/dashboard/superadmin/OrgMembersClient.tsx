// src/components/dashboard/superadmin/OrgMembersClient.tsx
"use client";

import { ArrowLeft, Eye, Pencil, RefreshCw, Search, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import {
  DataTable,
  EmptyState,
  InlineAlert,
  PageContainer,
  PageHeader,
  SectionCard,
  TableSkeleton,
} from "@/components/app/ui";
import { PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import OrgMemberEditDialog from "./OrgMemberEditDialog";
import OrgMemberViewDialog from "./OrgMemberViewDialog";
import {
  formatDate,
  getJson,
  type OrgMemberRow,
  type OrgMembersResponse,
  statusVariant,
} from "./org-types";

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "deactivated", label: "Deactivated" },
  { value: "rejected", label: "Rejected" },
] as const;

const EMPTY_RESPONSE: OrgMembersResponse = {
  organization: { id: "", name: "" },
  members: [],
  pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
  summary: {
    totalMembers: 0,
    byStatus: { active: 0, pending: 0, deactivated: 0, rejected: 0 },
  },
};

function parsePositiveInt(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function roleLabel(member: OrgMemberRow) {
  if (member.isOwner) return "Owner";
  if (member.role === "manager") return "Manager";
  return "Employee";
}

function MemberActionButtons({
  member,
  onView,
  onEdit,
}: {
  member: OrgMemberRow;
  onView: () => void;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`View ${member.name}`}
        title={`View ${member.name}`}
        onClick={onView}
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Edit ${member.name}`}
        title={`Edit ${member.name}`}
        onClick={onEdit}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

export default function OrgMembersClient({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const page = parsePositiveInt(searchParams.get("page"), 1);
  const pageSize = Math.min(parsePositiveInt(searchParams.get("pageSize"), 20), 100);
  const rawStatus = searchParams.get("status") || "all";
  const status = STATUS_FILTERS.some((filter) => filter.value === rawStatus) ? rawStatus : "all";
  const searchFromUrl = searchParams.get("search") || "";

  const [searchInput, setSearchInput] = useState(searchFromUrl);
  const deferredSearch = useDeferredValue(searchInput);
  const [response, setResponse] = useState<OrgMembersResponse>(EMPTY_RESPONSE);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [viewMembershipId, setViewMembershipId] = useState<string | null>(null);
  const [editMembershipId, setEditMembershipId] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(searchFromUrl);
  }, [searchFromUrl]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (deferredSearch === searchFromUrl) return;
      const params = new URLSearchParams(searchParams.toString());
      if (deferredSearch.trim()) params.set("search", deferredSearch.trim());
      else params.delete("search");
      params.set("page", "1");
      startTransition(() => {
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [deferredSearch, pathname, router, searchFromUrl, searchParams, startTransition]);

  const queryKey = useMemo(
    () =>
      JSON.stringify({
        organizationId,
        page,
        pageSize,
        status,
        search: searchFromUrl.trim(),
        reloadToken,
      }),
    [organizationId, page, pageSize, status, searchFromUrl, reloadToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setErrorText("");

    void (async () => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
        });
        if (status && status !== "all") params.set("status", status);
        if (searchFromUrl.trim()) params.set("search", searchFromUrl.trim());

        const data = await getJson<OrgMembersResponse>(
          `/api/superadmin/organizations/${organizationId}/members?${params.toString()}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setResponse(data);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setErrorText(error instanceof Error ? error.message : "Failed to load members.");
        setResponse(EMPTY_RESPONSE);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [queryKey, organizationId, page, pageSize, status, searchFromUrl]);

  const updateParams = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value == null || value === "" || (key === "status" && value === "all")) {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  };

  const handleMemberSaved = (updated: OrgMemberRow) => {
    setResponse((current) => ({
      ...current,
      members: current.members.map((member) => (member.id === updated.id ? updated : member)),
    }));
  };

  const orgName = response.organization.name || "Organization";
  const members = response.members;
  const summary = response.summary;

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Organization members"
        title="Members"
        description={`${orgName} · ${summary.totalMembers} total members · view and edit profiles`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/superadmin/organizations/${organizationId}`}>
                <ArrowLeft className="h-4 w-4" />
                Back to org
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => setReloadToken((token) => token + 1)}
            >
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>
        }
      />

      {errorText ? <InlineAlert tone="danger">{errorText}</InlineAlert> : null}

      <SectionCard
        title="Filters"
        description="Search by name, email, or employee ID. Status chips show org-wide counts."
      >
        <div className="flex flex-col gap-3">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
            <Input
              className="pl-8"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search name, email, or employee ID"
              aria-label="Search members"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((filter) => {
              const count =
                filter.value === "all"
                  ? summary.totalMembers
                  : (summary.byStatus[filter.value as keyof typeof summary.byStatus] ?? 0);
              const active = status === filter.value;
              return (
                <Button
                  key={filter.value}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  disabled={loading}
                  onClick={() =>
                    updateParams({
                      status: filter.value === "all" ? null : filter.value,
                      page: "1",
                    })
                  }
                >
                  {filter.label}
                  <span className="ml-1.5 text-xs opacity-80">{count}</span>
                </Button>
              );
            })}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon={Users}
        title="Member roster"
        description={`${response.pagination.totalItems} matching · page ${response.pagination.page} of ${response.pagination.totalPages}`}
      >
        {loading ? (
          <TableSkeleton rows={8} />
        ) : members.length === 0 ? (
          <EmptyState
            title="No members found"
            description="Try a different search term or status filter."
          />
        ) : (
          <>
            <div className="md:hidden flex flex-col gap-3">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="rounded-lg border border-[var(--color-border)] px-3 py-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--color-foreground)]">
                        {member.name}
                      </p>
                      <p className="truncate text-xs text-[var(--color-muted-foreground)]">
                        {member.email || "No email"}
                      </p>
                    </div>
                    <Badge variant={statusVariant(member.status)} className="capitalize shrink-0">
                      {member.status}
                    </Badge>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[var(--color-muted-foreground)]">
                    <span>{roleLabel(member)}</span>
                    <span>{member.employeeId || "—"}</span>
                    <span>{member.department || "No department"}</span>
                    <span>{member.locationName || "No office"}</span>
                  </div>
                  <div className="mt-3 border-t border-[var(--color-border)] pt-2">
                    <MemberActionButtons
                      member={member}
                      onView={() => setViewMembershipId(member.id)}
                      onEdit={() => setEditMembershipId(member.id)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block">
              <DataTable hint="View or edit member profiles for this organization." stickyHeader>
                <table className="text-left text-sm text-[var(--color-muted-foreground)]">
                  <thead className="border-b border-[var(--color-border)]">
                    <tr>
                      {[
                        "Name",
                        "Email",
                        "Employee ID",
                        "Role",
                        "Status",
                        "Department",
                        "Designation",
                        "Location",
                        "Joined",
                        "Actions",
                      ].map((heading) => (
                        <th
                          key={heading}
                          className={`py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]${
                            heading === "Actions" ? " text-right" : ""
                          }`}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {members.map((member) => (
                      <tr key={member.id}>
                        <td className="py-3 pr-4 font-medium text-[var(--color-foreground)]">
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            {member.name}
                            {member.isOwner ? (
                              <Badge variant="secondary" className="text-[10px]">
                                Owner
                              </Badge>
                            ) : null}
                          </span>
                        </td>
                        <td className="py-3 pr-4">{member.email || "—"}</td>
                        <td className="py-3 pr-4 text-[var(--color-foreground)]">
                          {member.employeeId || "—"}
                        </td>
                        <td className="py-3 pr-4 capitalize">{roleLabel(member)}</td>
                        <td className="py-3 pr-4">
                          <Badge variant={statusVariant(member.status)} className="capitalize">
                            {member.status}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4">{member.department || "—"}</td>
                        <td className="py-3 pr-4">{member.designation || "—"}</td>
                        <td className="py-3 pr-4">{member.locationName || "—"}</td>
                        <td className="py-3 pr-4 text-[var(--color-foreground)]">
                          {formatDate(member.joiningDate || member.createdAt)}
                        </td>
                        <td className="py-3 pr-0">
                          <MemberActionButtons
                            member={member}
                            onView={() => setViewMembershipId(member.id)}
                            onEdit={() => setEditMembershipId(member.id)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTable>
            </div>
          </>
        )}

        <PaginationControls
          page={response.pagination.page || page}
          pageSize={response.pagination.pageSize || pageSize}
          totalItems={response.pagination.totalItems}
          totalPages={response.pagination.totalPages}
          busy={loading}
          onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          onPageSizeChange={(nextPageSize) =>
            updateParams({ pageSize: String(nextPageSize), page: "1" })
          }
        />
      </SectionCard>

      <OrgMemberViewDialog
        open={Boolean(viewMembershipId)}
        organizationId={organizationId}
        membershipId={viewMembershipId}
        onOpenChange={(open) => {
          if (!open) setViewMembershipId(null);
        }}
      />
      <OrgMemberEditDialog
        open={Boolean(editMembershipId)}
        organizationId={organizationId}
        membershipId={editMembershipId}
        onOpenChange={(open) => {
          if (!open) setEditMembershipId(null);
        }}
        onSaved={handleMemberSaved}
      />
    </PageContainer>
  );
}
