"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import {
  MANAGER_TRACKER_STATUS_LABELS,
  type DailyTrackerResponse,
  type DailyTrackerRow,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";
import {
  PaginationControls,
  TrackerStatusBadge,
  formatTimeLabel,
  getDurationMetrics,
} from "@/components/dashboard/manager/manager-report-ui";

const EMPTY_RESPONSE: DailyTrackerResponse = {
  data: [],
  filters: {
    departments: [],
    designations: [],
    selectedDate: new Date().toLocaleDateString("en-CA"),
    officeTimezone: "UTC",
    officeEndTime: "17:30",
    requireManagerApproval: true,
    isToday: true,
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
    checkedInCount: 0,
    pendingApprovalCount: 0,
    activeSessionCount: 0,
    statusCounts: {},
  },
};

const STATUS_OPTIONS = Object.entries(MANAGER_TRACKER_STATUS_LABELS) as Array<
  [ManagerTrackerStatus, string]
>;

function normalizeDailyTrackerResponse(payload: Partial<DailyTrackerResponse> & { rows?: DailyTrackerRow[]; employees?: DailyTrackerRow[] }): DailyTrackerResponse {
  const data = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.rows) ? payload.rows : Array.isArray(payload.employees) ? payload.employees : [];
  const filters = { ...EMPTY_RESPONSE.filters, ...(payload.filters ?? {}) };
  const pagination = { ...EMPTY_RESPONSE.pagination, ...(payload.pagination ?? {}) };
  const summary = { ...EMPTY_RESPONSE.summary, ...(payload.summary ?? {}) };

  return { data, filters, pagination, summary };
}

function DailyTrackerTable({
  rows,
  loading,
  officeEndTime,
}: {
  rows: DailyTrackerRow[];
  loading: boolean;
  officeEndTime: string;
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
        title="No activity rows matched the active tracker filters"
        description="Try another date, status, or employee search to inspect a different operating slice."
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
            <th className="pb-3 pr-4 font-semibold">Check-in time</th>
            <th className="pb-3 pr-4 font-semibold">Check-out time</th>
            <th className="pb-3 pr-4 font-semibold">Status</th>
            <th className="pb-3 pr-4 text-right font-semibold">Duration (hours)</th>
            <th className="pb-3 text-right font-semibold">Duration (minutes)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row) => {
            const duration = getDurationMetrics({
              checkIn: row.checkIn,
              checkOut: row.checkOut,
              officeEndTime,
            });

            return (
              <tr key={row.userId} className="transition-colors hover:bg-white/45">
                <td className="py-4 pr-4 font-semibold text-slate-900">{row.employeeId}</td>
                <td className="py-4 pr-4 font-medium text-slate-900">{row.name}</td>
                <td className="py-4 pr-4">{row.designation ?? "Not assigned"}</td>
                <td className="py-4 pr-4">{row.department ?? "Unassigned"}</td>
                <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkIn)}</td>
                <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkOut)}</td>
                <td className="py-4 pr-4">
                  <TrackerStatusBadge
                    status={row.status}
                    managerApproved={row.managerApproved}
                    approvalRequired={row.approvalRequired}
                  />
                </td>
                <td className="py-4 pr-4 text-right font-semibold text-slate-900">{duration.hoursLabel}</td>
                <td className="py-4 text-right font-semibold text-slate-900">{duration.minutesLabel}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function DailyTrackerClient() {
  const [response, setResponse] = useState<DailyTrackerResponse>(EMPTY_RESPONSE);
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState(EMPTY_RESPONSE.filters.selectedDate);
  const [status, setStatus] = useState("all");
  const [department, setDepartment] = useState("all");
  const [designation, setDesignation] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const deferredSearch = useDeferredValue(search.trim());

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, selectedDate, status, department, designation, pageSize]);

  useEffect(() => {
    const controller = new AbortController();

    const loadDailyTracker = async () => {
      try {
        setLoading(true);
        setErrorText("");

        const query = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          date: selectedDate,
        });

        if (deferredSearch) {
          query.set("search", deferredSearch);
        }

        if (status !== "all") {
          query.set("status", status);
        }

        if (department !== "all") {
          query.set("department", department);
        }

        if (designation !== "all") {
          query.set("designation", designation);
        }

        const response = await fetch(`/api/manager/daily-tracker?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as DailyTrackerResponse & { error?: string };

        if (!response.ok) {
          throw new Error(data.error || "Failed to load daily tracker.");
        }

        setResponse(normalizeDailyTrackerResponse(data));
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setErrorText(error instanceof Error ? error.message : "Failed to load daily tracker.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadDailyTracker();

    return () => controller.abort();
  }, [deferredSearch, selectedDate, status, department, designation, page, pageSize, refreshKey]);

  const resetFilters = () => {
    setSearch("");
    setSelectedDate(new Date().toLocaleDateString("en-CA"));
    setStatus("all");
    setDepartment("all");
    setDesignation("all");
    setPageSize(20);
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-8">
      <PageHeader
        eyebrow="Manager reporting"
        title="Daily tracker"
        description={`Track employee and manager check-in, check-out, attendance status, and live duration metrics for ${response.filters.selectedDate}. Open sessions continue counting in real time while the selected date is the current office day.`}
        actions={
          <button type="button" className="cta-secondary px-5 py-3" onClick={() => setRefreshKey((current) => current + 1)}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <SectionCard
        title="Tracker filters"
        description="Search and slice the tracker by date, status, department, or designation."
        className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(212,238,247,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
        action={
          <button type="button" className="cta-ghost px-4 py-2 text-sm" onClick={resetFilters}>
            Clear filters
          </button>
        }
      >
        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-[1.35fr_0.8fr_0.8fr_0.8fr_0.8fr]">
          <label className="input-shell">
            <span className="input-label">Search</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input-control py-2.5 pl-11 text-sm"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search tracker rows"
              />
            </div>
          </label>

          <label className="input-shell">
            <span className="input-label">Date</span>
            <input
              type="date"
              className="input-control py-2.5 text-sm"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </label>

          <label className="input-shell">
            <span className="input-label">Status</span>
            <select className="input-control py-2.5 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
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
        title="Daily activity rows"
        description={`${response.summary.filteredEmployees} team members in view, ${response.summary.checkedInCount} checked in, ${response.summary.activeSessionCount} active sessions, ${response.summary.pendingApprovalCount} pending approval. Tracker timezone: ${response.filters.officeTimezone}.`}
        className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(240,239,246,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
      >
        {errorText ? (
          <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {errorText}
          </div>
        ) : null}

        <DailyTrackerTable
          rows={response.data}
          loading={loading}
          officeEndTime={response.filters.officeEndTime}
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
