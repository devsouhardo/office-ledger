"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { Activity, CalendarRange, Gauge, RefreshCw, Search, SlidersHorizontal, Trophy } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard } from "@/components/app/ui";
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
  dailyOfficeHours: string;
  expectedWorkingDays: string;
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
        description="Change the reporting window, search term, or department filters to load another ranking slice."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-[1600px] text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.24em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">Rank</th>
            <th className="pb-3 pr-4 font-semibold">Employee</th>
            <th className="pb-3 pr-4 font-semibold">Designation</th>
            <th className="pb-3 pr-4 font-semibold">Department</th>
            <th className="pb-3 pr-4 font-semibold">Joining</th>
            <th className="pb-3 pr-4 font-semibold">Effective start</th>
            <th className="pb-3 pr-4 font-semibold">Expected days</th>
            <th className="pb-3 pr-4 font-semibold">Present</th>
            <th className="pb-3 pr-4 font-semibold">Late</th>
            <th className="pb-3 pr-4 font-semibold">Half day</th>
            <th className="pb-3 pr-4 font-semibold">Absent</th>
            <th className="pb-3 pr-4 font-semibold">Paid</th>
            <th className="pb-3 pr-4 font-semibold">Sick</th>
            <th className="pb-3 pr-4 font-semibold">Casual</th>
            <th className="pb-3 pr-4 font-semibold">Unpaid</th>
            <th className="pb-3 pr-4 font-semibold">Hours</th>
            <th className="pb-3 pr-4 font-semibold">Attendance %</th>
            <th className="pb-3 pr-4 font-semibold">Productivity</th>
            <th className="pb-3 font-semibold">Performance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row, index) => (
            <tr key={row.userId} className="transition-colors hover:bg-white/45">
              <td className="py-4 pr-4 font-semibold text-slate-900">{(page - 1) * pageSize + index + 1}</td>
              <td className="py-4 pr-4">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">{row.name}</p>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{row.employeeId}</p>
                </div>
              </td>
              <td className="py-4 pr-4">{row.designation ?? "Not assigned"}</td>
              <td className="py-4 pr-4">{row.department ?? "Unassigned"}</td>
              <td className="py-4 pr-4">{formatDateLabel(row.joiningDate)}</td>
              <td className="py-4 pr-4">{formatDateLabel(row.effectiveStart)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.expectedWorkingDays}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.presentCount}</td>
              <td className="py-4 pr-4 font-medium text-amber-700">{row.lateCount}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.halfDayCount}</td>
              <td className="py-4 pr-4">
                <div className="space-y-1">
                  <p className="font-medium text-rose-700">{row.absentCount}</p>
                  <p className="text-xs text-slate-400">No-show: {row.noShowCount}</p>
                </div>
              </td>
              <td className="py-4 pr-4">{row.paidLeaveCount}</td>
              <td className="py-4 pr-4">{row.sickLeaveCount}</td>
              <td className="py-4 pr-4">{row.casualLeaveCount}</td>
              <td className="py-4 pr-4">{row.unpaidLeaveCount}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatMetric(row.totalWorkingHours)}</td>
              <td className="py-4 pr-4 font-semibold text-slate-900">{formatMetric(row.attendancePercentage, "%")}</td>
              <td className="py-4 pr-4 font-semibold text-slate-900">{formatMetric(row.productivityIndex, "%")}</td>
              <td className="py-4 font-semibold text-emerald-700">{formatMetric(row.performanceIndex, "%")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
  const [draftDailyOfficeHours, setDraftDailyOfficeHours] = useState("");
  const [draftExpectedWorkingDays, setDraftExpectedWorkingDays] = useState("");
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

        if (appliedTimeline.dailyOfficeHours.trim()) {
          query.set("dailyOfficeHours", appliedTimeline.dailyOfficeHours.trim());
        }

        if (appliedTimeline.expectedWorkingDays.trim()) {
          query.set("expectedWorkingDays", appliedTimeline.expectedWorkingDays.trim());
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
      dailyOfficeHours: draftDailyOfficeHours,
      expectedWorkingDays: draftExpectedWorkingDays,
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
    <div className="mx-auto max-w-[1700px] space-y-8">
      <PageHeader
        eyebrow="Manager reporting"
        title="Performance index ranking"
        description="Select a reporting timeline first, then inspect the ranking and apply compact filters on that result set. Office hours are auto-derived from office end time minus office start time unless you use an override."
        actions={
          <button
            type="button"
            className="cta-secondary px-4 py-2.5 text-sm"
            onClick={() => setRefreshKey((current) => current + 1)}
            disabled={!appliedTimeline}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <SectionCard
        title="Timeline selection"
        description="Choose the reporting period first. Hours are auto-calculated from the office schedule, and optional overrides stay here so the filter bar can stay compact after the data loads."
        className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(212,238,247,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {appliedTimeline ? (
              <button type="button" className="cta-ghost px-3 py-2 text-sm" onClick={clearTimeline}>
                Reset timeline
              </button>
            ) : null}
            <button type="button" className="cta-primary px-4 py-2.5 text-sm" onClick={applyTimeline}>
              <CalendarRange className="h-4 w-4" />
              View ranking
            </button>
          </div>
        }
      >
        <div className="grid gap-3 lg:grid-cols-[0.8fr_0.8fr_0.7fr_0.7fr]">
          <label className="input-shell">
            <span className="input-label">Start date</span>
            <input className="input-control py-2.5 text-sm" type="date" value={draftStartDate} onChange={(event) => setDraftStartDate(event.target.value)} />
          </label>

          <label className="input-shell">
            <span className="input-label">End date</span>
            <input className="input-control py-2.5 text-sm" type="date" value={draftEndDate} onChange={(event) => setDraftEndDate(event.target.value)} />
          </label>

          <label className="input-shell">
            <span className="input-label">Daily office hours override</span>
            <input
              className="input-control py-2.5 text-sm"
              type="number"
              min="0"
              step="0.25"
              value={draftDailyOfficeHours}
              onChange={(event) => setDraftDailyOfficeHours(event.target.value)}
              placeholder={`Auto: ${response.filters.dailyOfficeHours || "0.00"}`}
            />
          </label>

          <label className="input-shell">
            <span className="input-label">Expected days override</span>
            <input
              className="input-control py-2.5 text-sm"
              type="number"
              min="0"
              step="1"
              value={draftExpectedWorkingDays}
              onChange={(event) => setDraftExpectedWorkingDays(event.target.value)}
              placeholder={`Auto: ${response.filters.expectedWorkingDays || 0}`}
            />
          </label>
        </div>

        <div className="mt-4 rounded-2xl border border-white/60 bg-white/70 px-4 py-3 text-sm text-slate-600">
          Current timeline: <span className="font-semibold text-slate-900">{timelineLabel}</span>
        </div>
      </SectionCard>

      {!appliedTimeline ? (
        <EmptyState
          title="Select a timeline to load the ranking"
          description="The table and compact filters will appear after you choose a reporting period."
        />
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
            />
            <StatCard label="Avg performance index" value={formatMetric(response.summary.averagePerformanceIndex, "%")} icon={Gauge} />
            <StatCard label="Avg productivity index" value={formatMetric(response.summary.averageProductivityIndex, "%")} icon={Activity} />
          </div>

          <section className="surface-card border border-[#c4bddb] bg-[linear-gradient(145deg,rgba(240,239,246,0.96)_0%,rgba(255,255,255,0.94)_100%)] p-4 shadow-[0_20px_44px_-34px_rgba(17,34,69,0.3)]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <SlidersHorizontal className="h-4 w-4 text-slate-500" />
                Compact filters
              </div>
              <button type="button" className="cta-ghost w-fit px-3 py-2 text-sm" onClick={resetFilters}>
                Clear filters
              </button>
            </div>

            <div className="mt-3 grid gap-3 xl:grid-cols-[1.2fr_0.8fr_0.8fr_0.75fr]">
              <label className="input-shell">
                <span className="input-label">Search</span>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input-control py-2 pl-10 text-sm"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search employees"
                  />
                </div>
              </label>

              <label className="input-shell">
                <span className="input-label">Department</span>
                <select className="input-control py-2 text-sm" value={department} onChange={(event) => setDepartment(event.target.value)}>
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
                <select className="input-control py-2 text-sm" value={designation} onChange={(event) => setDesignation(event.target.value)}>
                  <option value="all">All designations</option>
                  {response.filters.designations.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="input-shell">
                <span className="input-label">Rank by</span>
                <select
                  className="input-control py-2 text-sm"
                  value={rankingMetric}
                  onChange={(event) => setRankingMetric(event.target.value as PerformanceRankingMetric)}
                >
                  <option value="performanceIndex">Performance index</option>
                  <option value="attendancePercentage">Attendance percentage</option>
                  <option value="productivityIndex">Productivity index</option>
                </select>
              </label>
            </div>

            <div className="mt-3 rounded-2xl border border-white/60 bg-white/70 px-3 py-2.5 text-xs text-slate-600">
              Ranking is sorted by <span className="font-semibold text-slate-900">{getRankingMetricLabel(response.filters.rankingMetric)}</span>. Attendance score uses <span className="font-semibold text-slate-900">present + late + half day - (every 3 lates as 1 point + half-day penalty + absent + unpaid leave)</span>.
            </div>
          </section>

          <SectionCard
            title="Performance ranking table"
            description={`${response.summary.filteredEmployees} employees in view for the selected timeline. Performance index is the average of attendance percentage and productivity index.`}
            className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(240,239,246,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]"
          >
            {errorText ? (
              <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                {errorText}
              </div>
            ) : null}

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
    </div>
  );
}
