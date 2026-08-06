"use client";

import { ArrowRight, RefreshCw, Search, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import {
  DataTable,
  EmptyState,
  FilterBar,
  PageContainer,
  PageHeader,
  SectionCard,
  TableSkeleton,
} from "@/components/app/ui";
import {
  formatDateLabel,
  PaginationControls,
} from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EmployeeMasterchartResponse, EmployeeMasterchartRow } from "@/lib/manager-reporting";
import { useAppSession as useSession } from "@/lib/use-app-session";

const EMPTY_RESPONSE: EmployeeMasterchartResponse = {
  data: [],
  filters: { departments: [], designations: [] },
  pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
  summary: { totalEmployees: 0, filteredEmployees: 0 },
};

const selectClass =
  "h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm disabled:opacity-50";

function MasterchartTable({
  rows,
  loading,
  onOpenEmployee,
}: {
  rows: EmployeeMasterchartRow[];
  loading: boolean;
  onOpenEmployee: (userId: string) => void;
}) {
  if (loading) return <TableSkeleton rows={6} />;
  if (rows.length === 0)
    return (
      <EmptyState
        title="No employees in this view"
        description="Try a different status tab, search term, or department filter to find team members."
        action={
          <span className="inline-flex items-center gap-2 text-sm text-[var(--color-muted-foreground)]">
            <Users className="h-4 w-4" />
            Adjust filters above
          </span>
        }
      />
    );

  return (
    <DataTable
      hint="Scroll horizontally on smaller screens. Select a row to open the employee profile."
      stickyHeader
    >
      <table className="text-left text-sm text-[var(--color-muted-foreground)]">
        <thead className="border-b border-[var(--color-border)]">
          <tr>
            {[
              "ID",
              "Name",
              "Designation",
              "Department",
              "Joining date",
              "Contact number",
              "Role",
              "Status",
              "Email",
            ].map((h) => (
              <th
                key={h}
                className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">
          {rows.map((row) => (
            <tr
              key={row.membershipId ?? row.userId}
              tabIndex={0}
              onClick={() => onOpenEmployee(row.membershipId ?? row.userId)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpenEmployee(row.membershipId ?? row.userId);
                }
              }}
              className="cursor-pointer transition-colors hover:bg-[var(--color-primary-muted)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-inset"
            >
              <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">
                {row.employeeId}
              </td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-primary-text)] underline decoration-[var(--color-primary)]/40 underline-offset-4">
                {row.name}
              </td>
              <td className="py-3.5 pr-4">{row.designation ?? "Not assigned"}</td>
              <td className="py-3.5 pr-4">{row.department ?? "Unassigned"}</td>
              <td className="py-3.5 pr-4 text-[var(--color-foreground)]">
                {formatDateLabel(row.joiningDate)}
              </td>
              <td className="py-3.5 pr-4 text-[var(--color-foreground)]">
                {row.contactNumber ?? "—"}
              </td>
              <td className="py-3.5 pr-4">
                {row.isSupermanager
                  ? "Organization owner"
                  : row.role === "manager"
                    ? "Manager"
                    : "Employee"}
              </td>
              <td className="py-3.5 pr-4 capitalize">{row.status ?? "active"}</td>
              <td className="py-3.5 text-[var(--color-foreground)]">
                <div className="flex min-w-[220px] items-center justify-between gap-3">
                  <span className="truncate">{row.email}</span>
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-muted-foreground)]">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

export default function EmployeeMasterchartClient() {
  const router = useRouter();
  const { data: session } = useSession();
  const canViewDeactivated = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  const [response, setResponse] = useState<EmployeeMasterchartResponse>(EMPTY_RESPONSE);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [designation, setDesignation] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "active" | "pending" | "rejected" | "deactivated"
  >("active");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const deferredSearch = useDeferredValue(search.trim());

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, department, designation, statusFilter, pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        setLoading(true);
        setErrorText("");
        const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (deferredSearch) query.set("search", deferredSearch);
        if (department !== "all") query.set("department", department);
        if (designation !== "all") query.set("designation", designation);
        query.set("status", statusFilter);
        const response = await fetch(`/api/manager/masterchart?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as EmployeeMasterchartResponse & { error?: string };
        if (!response.ok) throw new Error(data.error || "Failed to load employee list.");
        setResponse(data);
        setPage((p) => Math.min(p, Math.max(1, data.pagination.totalPages)));
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setErrorText(error instanceof Error ? error.message : "Failed to load employee list.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [deferredSearch, department, designation, statusFilter, page, pageSize, refreshKey]);

  const resetFilters = () => {
    setSearch("");
    setDepartment("all");
    setDesignation("all");
    setStatusFilter("active");
    setPageSize(20);
    setPage(1);
  };

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Manager reporting"
        title="Employees"
        description="Manage active, pending, rejected, and deactivated memberships. Open a member profile to edit company information."
        actions={
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((c) => c + 1)}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["active", "Active"],
            ["pending", "Pending"],
            ["rejected", "Rejected"],
            ...(canViewDeactivated ? [["deactivated", "Deactivated"] as const] : []),
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={statusFilter === value ? "default" : "outline"}
            onClick={() => setStatusFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      <SectionCard
        title="Search and filters"
        description="Search by employee ID, name, email, phone, department, or designation."
        action={
          <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
            Clear filters
          </Button>
        }
      >
        <FilterBar className="border-0 bg-transparent p-0">
          <div className="min-w-[200px] flex-1 space-y-1.5">
            <Label>Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employees"
                className="pl-9"
              />
            </div>
          </div>
          <div className="min-w-[160px] space-y-1.5">
            <Label>Department</Label>
            <select
              className={selectClass}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="all">All departments</option>
              {response.filters.departments.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] space-y-1.5">
            <Label>Designation</Label>
            <select
              className={selectClass}
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
            >
              <option value="all">All designations</option>
              {response.filters.designations.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </FilterBar>
      </SectionCard>

      <SectionCard
        title="Employee list"
        description={`${response.summary.filteredEmployees} employees in view across ${response.filters.departments.length} departments.`}
      >
        {errorText && (
          <div className="mb-4 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
            {errorText}
          </div>
        )}
        <MasterchartTable
          rows={response.data}
          loading={loading}
          onOpenEmployee={(userId) => router.push(`/people/${userId}`)}
        />
        <PaginationControls
          page={page}
          pageSize={pageSize}
          totalItems={response.pagination.totalItems}
          totalPages={response.pagination.totalPages}
          busy={loading}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </SectionCard>
    </PageContainer>
  );
}
