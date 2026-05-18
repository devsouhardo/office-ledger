"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { Activity, CalendarRange, Gauge, RefreshCw, Search, Trophy } from "lucide-react";
import {
  DataTable,
  EmptyState,
  FilterBar,
  FilterField,
  MobileTableCard,
  MobileTableCards,
  PageContainer,
  PageHeader,
  PageLoadingSkeleton,
  SectionCard,
  StatCard,
  TableSkeleton,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateLabel, PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import type {
  PerformanceIndexResponse,
  PerformanceIndexRow,
  PerformanceRankingMetric,
} from "@/lib/manager-reporting";

const EMPTY_RESPONSE: PerformanceIndexResponse = {
  data: [],
  filters: {
    departments: [],
    designations: [],
    startDate: "",
    endDate: "",
    officeTimezone: "UTC",
    expectedWorkingDays: 0,
    dailyOfficeHours: 0,
    rankingMetric: "performanceIndex",
    generatedAt: "",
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
    averageAttendancePercentage: 0,
    averageProductivityIndex: 0,
    averagePerformanceIndex: 0,
    topPerformer: null,
  },
};

function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  return { startDate, endDate };
}

function formatMetric(value: number, suffix = "") {
  return `${value.toFixed(2)}${suffix}`;
}

interface AppliedTimeline {
  startDate: string;
  endDate: string;
}

function getRankingMetricLabel(metric: PerformanceRankingMetric) {
  if (metric === "attendancePercentage") {
    return "Attendance %";
  }

  if (metric === "productivityIndex") {
    return "Productivity";
  }

  return "Performance";
}

function PerformanceIndexTable({
  rows,
  loading,
  page,
  pageSize,
}: {
  rows: PerformanceIndexRow[];
  loading: boolean;
  page: number;
  pageSize: number;
}) {
  if (loading) {
    return <TableSkeleton rows={8} />;
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No employees matched the active filters"
        description="Change the reporting window, search term, or department filters to load another ranking slice."
      />
    );
  }

  return (
    <>
      <div className="hidden md:block">
        <DataTable hint="Scroll horizontally to see all ranking columns." stickyHeader>
          <table className="text-left text-sm text-[var(--color-muted-foreground)]">
        <thead className="border-b border-[var(--color-border)] text-[11px] uppercase tracking-[0.24em] text-[var(--color-muted-foreground)]">
          <tr>
            <th className="sticky-col py-3 pr-4 align-middle font-semibold">Rank</th>
            <th className="sticky-col-2 py-3 pr-4 align-middle font-semibold">Employee</th>
            <th className="py-3 pr-4 align-middle font-semibold">Designation</th>
            <th className="py-3 pr-4 align-middle font-semibold">Department</th>
            <th className="py-3 pr-4 align-middle font-semibold">Joining</th>
            <th className="py-3 pr-4 align-middle font-semibold">Effective start</th>
            <th className="py-3 pr-4 align-middle font-semibold">Expected days</th>
            <th className="py-3 pr-4 align-middle font-semibold">Worked</th>
            <th className="py-3 pr-4 align-middle font-semibold">Late</th>
            <th className="py-3 pr-4 align-middle font-semibold">Half day</th>
            <th className="py-3 pr-4 align-middle font-semibold">Absent</th>
            <th className="py-3 pr-4 align-middle font-semibold">Paid</th>
            <th className="py-3 pr-4 align-middle font-semibold">Sick</th>
            <th className="py-3 pr-4 align-middle font-semibold">Casual</th>
            <th className="py-3 pr-4 align-middle font-semibold">Unpaid</th>
            <th className="py-3 pr-4 align-middle font-semibold">Hours</th>
            <th className="py-3 pr-4 align-middle font-semibold">Attendance %</th>
            <th className="py-3 pr-4 align-middle font-semibold">Productivity</th>
            <th className="py-3 align-middle font-semibold">Performance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">
          {rows.map((row, index) => (
            <tr key={row.userId} className="transition-colors hover:bg-[var(--color-primary-muted)]/50">
              <td className="sticky-col py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">{(page - 1) * pageSize + index + 1}</td>
              <td className="sticky-col-2 py-3.5 pr-4">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--color-foreground)]">{row.name}</p>
                  <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted-foreground)]">{row.employeeId}</p>
                </div>
              </td>
              <td className="py-3.5 pr-4">{row.designation ?? "Not assigned"}</td>
              <td className="py-3.5 pr-4">{row.department ?? "Unassigned"}</td>
              <td className="py-3.5 pr-4">{formatDateLabel(row.joiningDate)}</td>
              <td className="py-3.5 pr-4">{formatDateLabel(row.effectiveStart)}</td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">{row.expectedWorkingDays}</td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">{row.presentCount}</td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-warning-text)]">{row.lateCount}</td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">{row.halfDayCount}</td>
              <td className="py-3.5 pr-4">
                <div className="space-y-0.5">
                  <p className="font-medium text-[var(--color-danger-text)]">{row.absentCount}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">No-show: {row.noShowCount}</p>
                </div>
              </td>
              <td className="py-3.5 pr-4">{row.paidLeaveCount}</td>
              <td className="py-3.5 pr-4">{row.sickLeaveCount}</td>
              <td className="py-3.5 pr-4">{row.casualLeaveCount}</td>
              <td className="py-3.5 pr-4">{row.unpaidLeaveCount}</td>
              <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">{formatMetric(row.totalWorkingHours)}</td>
              <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">{formatMetric(row.attendancePercentage, "%")}</td>
              <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">{formatMetric(row.productivityIndex, "%")}</td>
              <td className="py-3.5 font-semibold text-[var(--color-success-text)]">{formatMetric(row.performanceIndex, "%")}</td>
            </tr>
          ))}
        </tbody>
          </table>
        </DataTable>
      </div>
      <MobileTableCards>
        {rows.map((row, index) => (
          <MobileTableCard key={row.userId}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-[var(--color-foreground)]">{row.name}</p>
                <p className="text-xs text-[var(--color-muted-foreground)]">{row.employeeId}</p>
              </div>
              <span className="text-sm font-semibold text-[var(--color-primary)]">#{(page - 1) * pageSize + index + 1}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <p>
                <span className="block text-xs text-[var(--color-muted-foreground)]">Attendance</span>
                <span className="font-semibold text-[var(--color-foreground)]">{formatMetric(row.attendancePercentage, "%")}</span>
              </p>
              <p>
                <span className="block text-xs text-[var(--color-muted-foreground)]">Performance</span>
                <span className="font-semibold text-[var(--color-foreground)]">{formatMetric(row.performanceIndex, "%")}</span>
              </p>
            </div>
          </MobileTableCard>
        ))}
      </MobileTableCards>
    </>
  );
}

export default function PerformanceIndexClient() {
  const { startDate: initialStartDate, endDate: initialEndDate } = getCurrentMonthRange();
  const [response, setResponse] = useState<PerformanceIndexResponse>(EMPTY_RESPONSE);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [designation, setDesignation] = useState("all");
  const [draftStartDate, setDraftStartDate] = useState(initialStartDate);
  const [draftEndDate, setDraftEndDate] = useState(initialEndDate);
  const [appliedTimeline, setAppliedTimeline] = useState<AppliedTimeline | null>(null);
  const [rankingMetric, setRankingMetric] = useState<PerformanceRankingMetric>("performanceIndex");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const deferredSearch = useDeferredValue(search.trim());

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, department, designation, rankingMetric, pageSize, appliedTimeline]);

  useEffect(() => {
    if (!appliedTimeline) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    const loadPerformanceIndex = async () => {
      try {
        setLoading(true);
        setErrorText("");

        const query = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          startDate: appliedTimeline.startDate,
          endDate: appliedTimeline.endDate,
          rankingMetric,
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


        const result = await fetch(`/api/manager/performance-index?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await result.json()) as PerformanceIndexResponse & { error?: string };

        if (!result.ok) {
          throw new Error(data.error || "Failed to load the performance index.");
        }

        setResponse(data);
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setErrorText(error instanceof Error ? error.message : "Failed to load the performance index.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadPerformanceIndex();

    return () => controller.abort();
  }, [appliedTimeline, deferredSearch, department, designation, rankingMetric, page, pageSize, refreshKey]);

  const resetFilters = () => {
    setSearch("");
    setDepartment("all");
    setDesignation("all");
    setRankingMetric("performanceIndex");
    setPage(1);
    setPageSize(20);
  };

  const applyTimeline = () => {
    if (!draftStartDate || !draftEndDate) {
      setErrorText("Start date and end date are required.");
      return;
    }

    if (draftStartDate > draftEndDate) {
      setErrorText("Start date cannot be later than end date.");
      return;
    }

    setErrorText("");
    setSearch("");
    setDepartment("all");
    setDesignation("all");
    setRankingMetric("performanceIndex");
    setPage(1);
    setAppliedTimeline({
      startDate: draftStartDate,
      endDate: draftEndDate,
    });
  };

  const clearTimeline = () => {
    setAppliedTimeline(null);
    setResponse(EMPTY_RESPONSE);
    setLoading(false);
    setErrorText("");
    setSearch("");
    setDepartment("all");
    setDesignation("all");
    setRankingMetric("performanceIndex");
    setPage(1);
  };

  const timelineLabel = appliedTimeline
    ? `${formatDateLabel(`${appliedTimeline.startDate}T00:00:00.000Z`)} to ${formatDateLabel(`${appliedTimeline.endDate}T00:00:00.000Z`)}`
    : "No timeline selected";

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Manager reporting"
        title="Performance index ranking"
        description="Select a reporting timeline first, then inspect the ranking and apply compact filters on that result set. Office hours and expected working days are calculated automatically."
        actions={
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((c) => c + 1)} disabled={!appliedTimeline}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      <SectionCard
        title="Timeline selection"
        description="Choose the reporting period. The system automatically calculates office hours and expected working days from workspace settings."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {appliedTimeline && <Button type="button" variant="ghost" size="sm" onClick={clearTimeline}>Reset timeline</Button>}
            <Button type="button" size="sm" onClick={applyTimeline}>
              <CalendarRange className="h-3.5 w-3.5" />
              View ranking
            </Button>
          </div>
        }
      >
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="perf-start">Start date</Label>
            <Input id="perf-start" type="date" value={draftStartDate} onChange={(e) => setDraftStartDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="perf-end">End date</Label>
            <Input id="perf-end" type="date" value={draftEndDate} onChange={(e) => setDraftEndDate(e.target.value)} />
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-[var(--color-info-border)] bg-[var(--color-info-surface)] px-4 py-3 text-sm text-[var(--color-info-text)]">
          Current timeline: <span className="font-semibold">{timelineLabel}</span>
        </div>
      </SectionCard>

      {!appliedTimeline ? (
        <EmptyState
          title="Select a timeline to load the ranking"
          description="The table and compact filters will appear after you choose a reporting period."
        />
      ) : loading && !response.filters.generatedAt ? (
        <PageLoadingSkeleton rows={8} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <StatCard
              label="Top performer"
              value={
                response.summary.topPerformer
                  ? `${response.summary.topPerformer.name} · ${formatMetric(response.summary.topPerformer.performanceIndex, "%")}`
                  : "No data"
              }
              icon={Trophy}
              tone="amber"
            />
            <StatCard label="Avg performance index" value={formatMetric(response.summary.averagePerformanceIndex, "%")} icon={Gauge} tone="brand" featured />
            <StatCard label="Avg productivity index" value={formatMetric(response.summary.averageProductivityIndex, "%")} icon={Activity} tone="sky" featured />
          </div>

          <SectionCard
            title="Compact filters"
            description="Search and slice the ranking on the selected timeline."
            action={<Button type="button" variant="ghost" size="sm" onClick={resetFilters}>Clear filters</Button>}
          >
            <FilterBar className="border-0 bg-transparent p-0">
              <FilterField label="Search" minWidth="12rem">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees" className="pl-9" />
                </div>
              </FilterField>

              <FilterField label="Department" shrink minWidth="10rem">
                <select className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]" value={department} onChange={(e) => setDepartment(e.target.value)}>
                  <option value="all">All departments</option>
                  {response.filters.departments.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </FilterField>

              <FilterField label="Designation" shrink minWidth="10rem">
                <select className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]" value={designation} onChange={(e) => setDesignation(e.target.value)}>
                  <option value="all">All designations</option>
                  {response.filters.designations.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </FilterField>

              <FilterField label="Rank by" shrink minWidth="10rem">
                <select className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]" value={rankingMetric} onChange={(e) => setRankingMetric(e.target.value as PerformanceRankingMetric)}>
                  <option value="performanceIndex">Performance index</option>
                  <option value="attendancePercentage">Attendance percentage</option>
                  <option value="productivityIndex">Productivity index</option>
                </select>
              </FilterField>
            </FilterBar>

            <p className="mt-3 text-xs text-[var(--color-muted-foreground)]">
              Ranking is sorted by <span className="font-semibold text-[var(--color-foreground)]">{getRankingMetricLabel(response.filters.rankingMetric)}</span>. Attendance score uses the SQL resolver: worked credit, punctuality, and tracked time.
            </p>
          </SectionCard>

          <SectionCard
            title="Performance ranking table"
            description={`${response.summary.filteredEmployees} employees in view for the selected timeline. Performance index is the average of attendance percentage and productivity index.`}
          >
            {errorText && (
              <div className="mb-4 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">{errorText}</div>
            )}

            <PerformanceIndexTable rows={response.data} loading={loading} page={page} pageSize={pageSize} />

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
        </>
      )}
    </PageContainer>
  );
}
