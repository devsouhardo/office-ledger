"use client";

import { RefreshCw, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  DataTable,
  EmptyState,
  FilterBar,
  MetricStrip,
  MobileTableCard,
  MobileTableCards,
  PageContainer,
  PageHeader,
  SectionCard,
  TableSkeleton,
} from "@/components/app/ui";
import {
  formatTimeLabel,
  getDurationMetrics,
  PaginationControls,
  TrackerStatusBadge,
} from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type DailyTrackerResponse,
  type DailyTrackerRow,
  MANAGER_TRACKER_STATUS_LABELS,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const EMPTY_RESPONSE: DailyTrackerResponse = {
  data: [],
  filters: {
    departments: [],
    designations: [],
    selectedDate: "",
    officeTimezone: "UTC",
    officeEndTime: "17:30",
    requireManagerApproval: true,
    isToday: true,
  },
  pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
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
const selectClass =
  "h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm disabled:opacity-50";

function statusFromQuery(value: string | null) {
  return STATUS_OPTIONS.some(([option]) => option === value) ? value! : "all";
}

function dateFromQuery(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function normalizeDailyTrackerResponse(
  payload: Partial<DailyTrackerResponse> & {
    rows?: DailyTrackerRow[];
    employees?: DailyTrackerRow[];
  },
): DailyTrackerResponse {
  const data = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.rows)
      ? payload.rows
      : Array.isArray(payload.employees)
        ? payload.employees
        : [];
  return {
    data,
    filters: { ...EMPTY_RESPONSE.filters, ...(payload.filters ?? {}) },
    pagination: { ...EMPTY_RESPONSE.pagination, ...(payload.pagination ?? {}) },
    summary: { ...EMPTY_RESPONSE.summary, ...(payload.summary ?? {}) },
  };
}

function DailyTrackerTable({
  rows,
  loading,
  officeEndTime,
  officeTimezone,
}: {
  rows: DailyTrackerRow[];
  loading: boolean;
  officeEndTime: string;
  officeTimezone: string;
}) {
  if (loading) return <TableSkeleton rows={6} />;
  if (rows.length === 0)
    return (
      <EmptyState
        title="No activity rows matched the active tracker filters"
        description="Try another date, status, or employee search to inspect a different operating slice."
      />
    );

  return (
    <>
      <div className="hidden md:block">
        <DataTable hint="Scroll horizontally to see all tracker columns." stickyHeader>
          <table className="text-left text-sm text-[var(--color-muted-foreground)]">
            <thead className="border-b border-[var(--color-border)]">
              <tr>
                {[
                  "ID",
                  "Name",
                  "Designation",
                  "Department",
                  "Check-in time",
                  "Check-out time",
                  "Status",
                  "Duration (hrs)",
                  "Duration (min)",
                ].map((h, i) => (
                  <th
                    key={h}
                    className={`py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)] ${i >= 7 ? "text-right" : ""}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {rows.map((row) => {
                const duration = getDurationMetrics({
                  checkIn: row.checkIn,
                  checkOut: row.checkOut,
                  officeEndTime,
                  timeZone: officeTimezone,
                });
                return (
                  <tr
                    key={row.userId}
                    className="transition-colors hover:bg-[var(--color-primary-muted)]/50"
                  >
                    <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">
                      {row.employeeId}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                      {row.name}
                    </td>
                    <td className="py-3.5 pr-4">{row.designation ?? "Not assigned"}</td>
                    <td className="py-3.5 pr-4">{row.department ?? "Unassigned"}</td>
                    <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                      {formatTimeLabel(row.checkIn, officeTimezone)}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                      {formatTimeLabel(row.checkOut, officeTimezone)}
                    </td>
                    <td className="py-3.5 pr-4">
                      <TrackerStatusBadge
                        status={row.status}
                        managerApproved={row.managerApproved}
                        approvalRequired={row.approvalRequired}
                      />
                    </td>
                    <td className="py-3.5 pr-4 text-right font-semibold text-[var(--color-foreground)]">
                      {duration.hoursLabel}
                    </td>
                    <td className="py-3.5 text-right font-semibold text-[var(--color-foreground)]">
                      {duration.minutesLabel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTable>
      </div>
      <MobileTableCards>
        {rows.map((row) => {
          const duration = getDurationMetrics({
            checkIn: row.checkIn,
            checkOut: row.checkOut,
            officeEndTime,
            timeZone: officeTimezone,
          });
          return (
            <MobileTableCard key={row.userId}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--color-foreground)]">{row.name}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">{row.employeeId}</p>
                </div>
                <TrackerStatusBadge
                  status={row.status}
                  managerApproved={row.managerApproved}
                  approvalRequired={row.approvalRequired}
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-[var(--color-muted-foreground)]">
                <p>
                  Check-in:{" "}
                  <span className="font-medium text-[var(--color-foreground)]">
                    {formatTimeLabel(row.checkIn, officeTimezone)}
                  </span>
                </p>
                <p>
                  Hours:{" "}
                  <span className="font-medium text-[var(--color-foreground)]">
                    {duration.hoursLabel}
                  </span>
                </p>
              </div>
            </MobileTableCard>
          );
        })}
      </MobileTableCards>
    </>
  );
}

export default function DailyTrackerClient() {
  const searchParams = useSearchParams();
  const [response, setResponse] = useState<DailyTrackerResponse>(EMPTY_RESPONSE);
  const [search, setSearch] = useState("");
  const dateQuery = dateFromQuery(searchParams.get("date"));
  const [selectedDate, setSelectedDate] = useState(dateQuery);
  const statusQuery = statusFromQuery(searchParams.get("status"));
  const [status, setStatus] = useState(statusQuery);
  const [department, setDepartment] = useState("all");
  const [designation, setDesignation] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const deferredSearch = useDebouncedValue(search.trim(), 300);

  useEffect(() => {
    setStatus(statusQuery);
  }, [statusQuery]);

  useEffect(() => {
    setSelectedDate(dateQuery);
  }, [dateQuery]);

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, selectedDate, status, department, designation, pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        setLoading(true);
        setErrorText("");
        const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (selectedDate) query.set("date", selectedDate);
        if (deferredSearch) query.set("search", deferredSearch);
        if (status !== "all") query.set("status", status);
        if (department !== "all") query.set("department", department);
        if (designation !== "all") query.set("designation", designation);
        const response = await fetch(`/api/manager/daily-tracker?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as DailyTrackerResponse & { error?: string };
        if (!response.ok) throw new Error(data.error || "Failed to load daily tracker.");
        const normalized = normalizeDailyTrackerResponse(data);
        setResponse(normalized);
        setSelectedDate((current) => current || normalized.filters.selectedDate);
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setErrorText(error instanceof Error ? error.message : "Failed to load daily tracker.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [deferredSearch, selectedDate, status, department, designation, page, pageSize, refreshKey]);

  const resetFilters = () => {
    setSearch("");
    setSelectedDate(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: response.filters.officeTimezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
    );
    setStatus("all");
    setDepartment("all");
    setDesignation("all");
    setPageSize(20);
    setPage(1);
  };

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Manager reporting"
        title="Daily tracker"
        description={`Track check-in, check-out, attendance status, and live duration metrics for ${response.filters.selectedDate}.`}
        actions={
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((c) => c + 1)}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      <SectionCard
        title="Tracker filters"
        description="Search and slice the tracker by date, status, department, or designation."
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
                placeholder="Search tracker rows"
                className="pl-9"
              />
            </div>
          </div>
          <div className="min-w-[140px] space-y-1.5">
            <Label>Date</Label>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <div className="min-w-[140px] space-y-1.5">
            <Label>Status</Label>
            <select
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[140px] space-y-1.5">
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
          <div className="min-w-[140px] space-y-1.5">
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

      <MetricStrip
        className="mb-1"
        metrics={[
          { label: "Team members", value: response.summary.filteredEmployees, tone: "primary" },
          {
            label: "Checked in",
            value: response.summary.checkedInCount,
            tone: response.summary.checkedInCount > 0 ? "success" : "muted",
          },
          {
            label: "Active sessions",
            value: response.summary.activeSessionCount,
            tone: response.summary.activeSessionCount > 0 ? "info" : "muted",
          },
          {
            label: "Pending approval",
            value: response.summary.pendingApprovalCount,
            tone: response.summary.pendingApprovalCount > 0 ? "warning" : "muted",
          },
        ]}
      />

      <SectionCard
        title="Daily activity rows"
        description={`Timezone: ${response.filters.officeTimezone}`}
      >
        {errorText && (
          <div className="mb-4 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-surface)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
            {errorText}
          </div>
        )}
        <DailyTrackerTable
          rows={response.data}
          loading={loading}
          officeEndTime={response.filters.officeEndTime}
          officeTimezone={response.filters.officeTimezone}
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
