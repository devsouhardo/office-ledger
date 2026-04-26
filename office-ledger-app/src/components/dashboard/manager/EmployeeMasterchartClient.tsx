"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Search, Trash2 } from "lucide-react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import type { EmployeeMasterchartResponse, EmployeeMasterchartRow } from "@/lib/manager-reporting";
import { formatDateLabel, PaginationControls } from "@/components/dashboard/manager/manager-report-ui";

const EMPTY_RESPONSE: EmployeeMasterchartResponse = {
  data: [],
  filters: {
    departments: [],
    designations: [],
  },
  pagination: {
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 1,
  },
  summary: {
    totalEmployees: 0,
    filteredEmployees: 0,
  },
};

function MasterchartTable({
  rows,
  loading,
  deletingUserId,
  onOpenEmployee,
  onDeleteEmployee,
}: {
  rows: EmployeeMasterchartRow[];
  loading: boolean;
  deletingUserId: string | null;
  onOpenEmployee: (userId: string) => void;
  onDeleteEmployee: (row: EmployeeMasterchartRow) => void;
}) {
  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton h-14 w-full" />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No employees matched the active filters"
        description="Adjust the search or filter controls to load another slice of the employee masterchart."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.24em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">ID</th>
            <th className="pb-3 pr-4 font-semibold">Name</th>
            <th className="pb-3 pr-4 font-semibold">Designation</th>
            <th className="pb-3 pr-4 font-semibold">Department</th>
            <th className="pb-3 pr-4 font-semibold">Joining date</th>
            <th className="pb-3 pr-4 font-semibold">Contact number</th>
            <th className="pb-3 font-semibold">Email</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row) => (
            <tr
              key={row.userId}
              tabIndex={0}
              role="button"
              onClick={() => onOpenEmployee(row.userId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onOpenEmployee(row.userId);
                }
              }}
              className="cursor-pointer transition-colors hover:bg-white/45 focus:outline-none focus:ring-2 focus:ring-[#5356ac]/35 focus:ring-inset"
            >
              <td className="py-4 pr-4 font-semibold text-slate-900">{row.employeeId}</td>
              <td className="py-4 pr-4 font-medium text-[#196680] underline decoration-[#55bbdd] underline-offset-4">
                {row.name}
              </td>
              <td className="py-4 pr-4">{row.designation ?? "Not assigned"}</td>
              <td className="py-4 pr-4">{row.department ?? "Unassigned"}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatDateLabel(row.joiningDate)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.contactNumber ?? "—"}</td>
              <td className="py-4 text-slate-700">
                <div className="flex min-w-[220px] items-center justify-between gap-3">
                  <span className="truncate">{row.email}</span>
                  <button
                    type="button"
                    disabled={deletingUserId === row.userId}
                    title={`Delete ${row.name}`}
                    aria-label={`Delete ${row.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteEmployee(row);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function EmployeeMasterchartClient() {
  const router = useRouter();
  const [response, setResponse] = useState<EmployeeMasterchartResponse>(EMPTY_RESPONSE);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [designation, setDesignation] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search.trim());

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, department, designation, pageSize]);

  useEffect(() => {
    const controller = new AbortController();

    const loadMasterchart = async () => {
      try {
        setLoading(true);
        setErrorText("");

        const query = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
        });

        if (deferredSearch) {
          query.set("search", deferredSearch);
        }

        if (department !== "all") {
          query.set("department", department);
        }

        if (designation !== "all") {
          query.set("designation", designation);
        }

        const response = await fetch(`/api/manager/masterchart?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as EmployeeMasterchartResponse & { error?: string };

        if (!response.ok) {
          throw new Error(data.error || "Failed to load employee masterchart.");
        }

        setResponse(data);
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setErrorText(error instanceof Error ? error.message : "Failed to load employee masterchart.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadMasterchart();

    return () => controller.abort();
  }, [deferredSearch, department, designation, page, pageSize, refreshKey]);

  const resetFilters = () => {
    setSearch("");
    setDepartment("all");
    setDesignation("all");
    setPageSize(20);
    setPage(1);
  };

  const deleteEmployee = async (row: EmployeeMasterchartRow) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete ${row.name}'s employee profile?\n\nEmail: ${row.email}\n\nThis will remove the employee from manager reports and disable their login access.`,
    );
    if (!confirmed) {
      return;
    }

    try {
      setDeletingUserId(row.userId);
      setErrorText("");

      const apiResponse = await fetch(`/api/manager/employees/${row.userId}`, {
        method: "DELETE",
      });
      const data = (await apiResponse.json()) as { error?: string };

      if (!apiResponse.ok) {
        throw new Error(data.error || "Failed to delete employee profile.");
      }

      setRefreshKey((current) => current + 1);
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : "Failed to delete employee profile.");
    } finally {
      setDeletingUserId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-8">
      <PageHeader
        eyebrow="Manager reporting"
        title="Employee masterchart"
        description="A manager-ready employee register with core HR identity, department, and contact fields. Use the filters to generate a focused masterchart for the current workspace."
        actions={
          <button type="button" className="cta-secondary px-5 py-3" onClick={() => setRefreshKey((current) => current + 1)}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <SectionCard
        title="Masterchart filters"
        description="Search by employee ID, name, email, phone, department, or designation."
        className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(212,238,247,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
        action={
          <button type="button" className="cta-ghost px-4 py-2 text-sm" onClick={resetFilters}>
            Clear filters
          </button>
        }
      >
        <div className="grid gap-3 lg:grid-cols-[1.4fr_0.8fr_0.8fr]">
          <label className="input-shell">
            <span className="input-label">Search</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input-control py-2.5 pl-11 text-sm"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search employees"
              />
            </div>
          </label>

          <label className="input-shell">
            <span className="input-label">Department</span>
            <select
              className="input-control py-2.5 text-sm"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
            >
              <option value="all">All departments</option>
              {response.filters.departments.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="input-shell">
            <span className="input-label">Designation</span>
            <select
              className="input-control py-2.5 text-sm"
              value={designation}
              onChange={(event) => setDesignation(event.target.value)}
            >
              <option value="all">All designations</option>
              {response.filters.designations.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>
      </SectionCard>

      <SectionCard
        title="Masterchart records"
        description={`${response.summary.filteredEmployees} employees in view across ${response.filters.departments.length} departments.`}
        className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(240,239,246,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
      >
        {errorText ? (
          <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {errorText}
          </div>
        ) : null}

        <MasterchartTable
          rows={response.data}
          loading={loading}
          deletingUserId={deletingUserId}
          onOpenEmployee={(userId) => router.push(`/employee-masterchart/${userId}`)}
          onDeleteEmployee={deleteEmployee}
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
    </div>
  );
}
