"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CalendarRange, Eye, Gauge, RefreshCw, Save, Search, ShieldCheck, SlidersHorizontal, Trophy, X } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/app/ui";
import { formatDateLabel, formatDateTimeLabel, PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import type { PerformanceIndexResponse, PerformanceIndexRow, PerformanceRankingMetric } from "@/lib/manager-reporting";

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
  pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
  permissions: { canCorrectRecords: false },
  summary: {
    totalEmployees: 0,
    filteredEmployees: 0,
    averageAttendancePercentage: 0,
    averageProductivityIndex: 0,
    averagePerformanceIndex: 0,
    topPerformer: null,
  },
};

type PerformanceDayRow = {
  membershipId: string;
  workDate: string;
  fullName: string;
  employeeId: string;
  dayStatus: string;
  rawDayStatus: string;
  expectedWorkFraction: number;
  workedFraction: number;
  absenceFraction: number;
  approvedLeaveFraction: number;
  halfDayFraction: number;
  checkInMode: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  lateByMinutes: number;
  lateReviewStatus: string | null;
  remoteApprovalStatus: string | null;
  missingCheckoutStatus: string | null;
  expectedMinutes: number;
  trackedMinutes: number;
  correctionId: string | null;
  correctionReason: string | null;
  isCorrected: boolean;
  firstDayGrace?: boolean;
};

type CorrectionForm = {
  dayStatus: string;
  expectedWorkFraction: string;
  workedFraction: string;
  absenceFraction: string;
  approvedLeaveFraction: string;
  halfDayFraction: string;
  expectedMinutes: string;
  trackedMinutes: string;
  reason: string;
  confirmed: boolean;
};

const CORRECTABLE_STATUSES = [
  "present",
  "absent",
  "late",
  "late_excused",
  "remote_approved",
  "remote_rejected",
  "remote_pending",
  "missing_checkout",
  "approved_leave",
  "half_day_present",
  "half_day_absent",
  "holiday",
  "weekend",
];

function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return {
    startDate: `${year}-${String(month).padStart(2, "0")}-01`,
    endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

function formatMetric(value: number, suffix = "") {
  const parsed = Number(value ?? 0);
  return `${Number.isFinite(parsed) ? parsed.toFixed(2) : "0.00"}${suffix}`;
}

function getRankingMetricLabel(metric: PerformanceRankingMetric) {
  if (metric === "attendancePercentage") return "Attendance %";
  if (metric === "productivityIndex") return "Productivity";
  return "Performance";
}

function prettyStatus(status: string | null | undefined) {
  return String(status ?? "unknown").replaceAll("_", " ");
}

function statusTone(status: string): "emerald" | "amber" | "rose" | "sky" | "slate" {
  if (["present", "remote", "remote_approved", "late_excused", "half_day_present"].includes(status)) return "emerald";
  if (["late", "late_pending", "remote_pending", "missing_checkout"].includes(status)) return "amber";
  if (["absent", "remote_rejected", "half_day_absent"].includes(status)) return "rose";
  if (["approved_leave", "holiday", "weekend"].includes(status)) return "sky";
  return "slate";
}

function correctionInitial(day: PerformanceDayRow): CorrectionForm {
  return {
    dayStatus: day.dayStatus,
    expectedWorkFraction: String(day.expectedWorkFraction),
    workedFraction: String(day.workedFraction),
    absenceFraction: String(day.absenceFraction),
    approvedLeaveFraction: String(day.approvedLeaveFraction),
    halfDayFraction: String(day.halfDayFraction),
    expectedMinutes: String(day.expectedMinutes),
    trackedMinutes: String(day.trackedMinutes),
    reason: "",
    confirmed: false,
  };
}

function PerformanceIndexTable({
  rows,
  loading,
  page,
  pageSize,
  onOpenDaily,
}: {
  rows: PerformanceIndexRow[];
  loading: boolean;
  page: number;
  pageSize: number;
  onOpenDaily: (row: PerformanceIndexRow) => void;
}) {
  if (loading) {
    return <div className="space-y-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="skeleton h-14 w-full" />)}</div>;
  }

  if (rows.length === 0) {
    return <EmptyState title="No employees matched the active filters" description="Change the reporting window, search term, or department filters to load another ranking slice." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-[1680px] text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.24em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">Rank</th>
            <th className="pb-3 pr-4 font-semibold">Employee</th>
            <th className="pb-3 pr-4 font-semibold">Designation</th>
            <th className="pb-3 pr-4 font-semibold">Department</th>
            <th className="pb-3 pr-4 font-semibold">Expected</th>
            <th className="pb-3 pr-4 font-semibold">Worked</th>
            <th className="pb-3 pr-4 font-semibold">Late</th>
            <th className="pb-3 pr-4 font-semibold">Absent</th>
            <th className="pb-3 pr-4 font-semibold">No-show</th>
            <th className="pb-3 pr-4 font-semibold">Leave</th>
            <th className="pb-3 pr-4 font-semibold">Hours</th>
            <th className="pb-3 pr-4 font-semibold">Attendance %</th>
            <th className="pb-3 pr-4 font-semibold">Productivity</th>
            <th className="pb-3 pr-4 font-semibold">Performance</th>
            <th className="pb-3 font-semibold">Daily</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row, index) => (
            <tr key={row.membershipId ?? row.userId} className="transition-colors hover:bg-white/45">
              <td className="py-4 pr-4 font-semibold text-slate-900">{(page - 1) * pageSize + index + 1}</td>
              <td className="py-4 pr-4">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">{row.name}</p>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{row.employeeId}</p>
                </div>
              </td>
              <td className="py-4 pr-4">{row.designation ?? "Not assigned"}</td>
              <td className="py-4 pr-4">{row.department ?? "Unassigned"}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.expectedWorkingDays}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.presentCount}</td>
              <td className="py-4 pr-4 font-medium text-amber-700">{row.lateCount}</td>
              <td className="py-4 pr-4 font-medium text-rose-700">{row.absentCount}</td>
              <td className="py-4 pr-4 font-medium text-rose-700">{row.noShowCount}</td>
              <td className="py-4 pr-4">{row.paidLeaveCount}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatMetric(row.totalWorkingHours)}</td>
              <td className="py-4 pr-4 font-semibold text-slate-900">{formatMetric(row.attendancePercentage, "%")}</td>
              <td className="py-4 pr-4 font-semibold text-slate-900">{formatMetric(row.productivityIndex, "%")}</td>
              <td className="py-4 pr-4 font-semibold text-emerald-700">{formatMetric(row.performanceIndex, "%")}</td>
              <td className="py-4">
                <button type="button" className="cta-secondary px-3 py-2 text-xs" onClick={() => onOpenDaily(row)}>
                  <Eye className="h-4 w-4" /> View days
                </button>
              </td>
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
  const [appliedTimeline, setAppliedTimeline] = useState<{ startDate: string; endDate: string } | null>(null);
  const [rankingMetric, setRankingMetric] = useState<PerformanceRankingMetric>("performanceIndex");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedRow, setSelectedRow] = useState<PerformanceIndexRow | null>(null);
  const [dailyRows, setDailyRows] = useState<PerformanceDayRow[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyError, setDailyError] = useState("");
  const [correctionTarget, setCorrectionTarget] = useState<PerformanceDayRow | null>(null);
  const [correctionForm, setCorrectionForm] = useState<CorrectionForm | null>(null);
  const [correctionSaving, setCorrectionSaving] = useState(false);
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
        const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize), startDate: appliedTimeline.startDate, endDate: appliedTimeline.endDate, rankingMetric });
        if (deferredSearch) query.set("search", deferredSearch);
        if (department !== "all") query.set("department", department);
        if (designation !== "all") query.set("designation", designation);

        const result = await fetch(`/api/manager/performance-index?${query.toString()}`, { cache: "no-store", signal: controller.signal });
        const data = (await result.json()) as PerformanceIndexResponse & { error?: string };
        if (!result.ok) throw new Error(data.error || "Failed to load the performance index.");
        setResponse(data);
      } catch (error: unknown) {
        if (!controller.signal.aborted) setErrorText(error instanceof Error ? error.message : "Failed to load the performance index.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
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
    resetFilters();
    setSelectedRow(null);
    setDailyRows([]);
    setAppliedTimeline({ startDate: draftStartDate, endDate: draftEndDate });
  };

  const clearTimeline = () => {
    setAppliedTimeline(null);
    setResponse(EMPTY_RESPONSE);
    setLoading(false);
    setErrorText("");
    setSelectedRow(null);
    setDailyRows([]);
    resetFilters();
  };

  const loadDailyRows = async (row: PerformanceIndexRow) => {
    if (!appliedTimeline || !row.membershipId) {
      setDailyError("This row does not include a membership ID.");
      return;
    }
    setSelectedRow(row);
    setDailyRows([]);
    setDailyLoading(true);
    setDailyError("");
    try {
      const query = new URLSearchParams({ membershipId: row.membershipId, startDate: appliedTimeline.startDate, endDate: appliedTimeline.endDate });
      const result = await fetch(`/api/manager/performance-index/daily?${query.toString()}`, { cache: "no-store" });
      const data = await result.json().catch(() => null) as { rows?: PerformanceDayRow[]; error?: string } | null;
      if (!result.ok || !data) throw new Error(data?.error || "Failed to load daily rows.");
      setDailyRows(data.rows ?? []);
    } catch (error) {
      setDailyError(error instanceof Error ? error.message : "Failed to load daily rows.");
    } finally {
      setDailyLoading(false);
    }
  };

  const openCorrection = (day: PerformanceDayRow) => {
    setCorrectionTarget(day);
    setCorrectionForm(correctionInitial(day));
  };

  const submitCorrection = async () => {
    if (!correctionTarget || !correctionForm) return;
    setCorrectionSaving(true);
    setDailyError("");
    try {
      if (!correctionForm.confirmed) throw new Error("Confirm that this is an official one-time correction.");
      const result = await fetch("/api/manager/performance-index/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          membershipId: correctionTarget.membershipId,
          correctionDate: correctionTarget.workDate,
          dayStatus: correctionForm.dayStatus,
          expectedWorkFraction: Number(correctionForm.expectedWorkFraction),
          workedFraction: Number(correctionForm.workedFraction),
          absenceFraction: Number(correctionForm.absenceFraction),
          approvedLeaveFraction: Number(correctionForm.approvedLeaveFraction),
          halfDayFraction: Number(correctionForm.halfDayFraction),
          expectedMinutes: Number(correctionForm.expectedMinutes),
          trackedMinutes: Number(correctionForm.trackedMinutes),
          reason: correctionForm.reason,
        }),
      });
      const data = await result.json().catch(() => null) as { day?: PerformanceDayRow; error?: string } | null;
      if (!result.ok || !data) throw new Error(data?.error || "Failed to create correction.");
      if (data.day) setDailyRows((rows) => rows.map((row) => row.workDate === data.day?.workDate ? data.day : row));
      setCorrectionTarget(null);
      setCorrectionForm(null);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setDailyError(error instanceof Error ? error.message : "Failed to create correction.");
    } finally {
      setCorrectionSaving(false);
    }
  };

  const timelineLabel = appliedTimeline ? `${formatDateLabel(`${appliedTimeline.startDate}T00:00:00.000Z`)} to ${formatDateLabel(`${appliedTimeline.endDate}T00:00:00.000Z`)}` : "No timeline selected";
  const canCorrectRecords = Boolean(response.permissions?.canCorrectRecords);

  return (
    <div className="mx-auto max-w-[1700px] space-y-8">
      <PageHeader
        eyebrow="Manager reporting"
        title="Performance index ranking"
        description="Select a reporting timeline first, then inspect ranking, daily status, and owner-only official corrections."
        actions={<button type="button" className="cta-secondary px-4 py-2.5 text-sm" onClick={() => setRefreshKey((current) => current + 1)} disabled={!appliedTimeline}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>}
      />

      <SectionCard title="Timeline selection" description="Choose the reporting period. The system automatically calculates office hours and expected working days from workspace settings." className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(212,238,247,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]" action={<div className="flex flex-wrap items-center gap-2">{appliedTimeline ? <button type="button" className="cta-ghost px-3 py-2 text-sm" onClick={clearTimeline}>Reset timeline</button> : null}<button type="button" className="cta-primary px-4 py-2.5 text-sm" onClick={applyTimeline}><CalendarRange className="h-4 w-4" /> View ranking</button></div>}>
        <div className="grid gap-3 lg:grid-cols-2">
          <label className="input-shell"><span className="input-label">Start date</span><input className="input-control py-2.5 text-sm" type="date" value={draftStartDate} onChange={(event) => setDraftStartDate(event.target.value)} /></label>
          <label className="input-shell"><span className="input-label">End date</span><input className="input-control py-2.5 text-sm" type="date" value={draftEndDate} onChange={(event) => setDraftEndDate(event.target.value)} /></label>
        </div>
        <div className="mt-4 rounded-2xl border border-white/60 bg-white/70 px-4 py-3 text-sm text-slate-600">Current timeline: <span className="font-semibold text-slate-900">{timelineLabel}</span></div>
      </SectionCard>

      {!appliedTimeline ? <EmptyState title="Select a timeline to load the ranking" description="The table and compact filters will appear after you choose a reporting period." /> : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <StatCard label="Top performer" value={response.summary.topPerformer ? `${response.summary.topPerformer.name} · ${formatMetric(response.summary.topPerformer.performanceIndex, "%")}` : "No data"} icon={Trophy} />
            <StatCard label="Avg performance index" value={formatMetric(response.summary.averagePerformanceIndex, "%")} icon={Gauge} />
            <StatCard label="Avg productivity index" value={formatMetric(response.summary.averageProductivityIndex, "%")} icon={Activity} />
          </div>

          <section className="surface-card border border-[#c4bddb] bg-[linear-gradient(145deg,rgba(240,239,246,0.96)_0%,rgba(255,255,255,0.94)_100%)] p-4 shadow-[0_20px_44px_-34px_rgba(17,34,69,0.3)]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex items-center gap-2 text-sm font-semibold text-slate-700"><SlidersHorizontal className="h-4 w-4 text-slate-500" /> Compact filters</div><button type="button" className="cta-ghost w-fit px-3 py-2 text-sm" onClick={resetFilters}>Clear filters</button></div>
            <div className="mt-3 grid gap-3 xl:grid-cols-[1.2fr_0.8fr_0.8fr_0.75fr]">
              <label className="input-shell"><span className="input-label">Search</span><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className="input-control py-2 pl-10 text-sm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search employees" /></div></label>
              <label className="input-shell"><span className="input-label">Department</span><select className="input-control py-2 text-sm" value={department} onChange={(event) => setDepartment(event.target.value)}><option value="all">All departments</option>{response.filters.departments.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
              <label className="input-shell"><span className="input-label">Designation</span><select className="input-control py-2 text-sm" value={designation} onChange={(event) => setDesignation(event.target.value)}><option value="all">All designations</option>{response.filters.designations.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
              <label className="input-shell"><span className="input-label">Rank by</span><select className="input-control py-2 text-sm" value={rankingMetric} onChange={(event) => setRankingMetric(event.target.value as PerformanceRankingMetric)}><option value="performanceIndex">Performance index</option><option value="attendancePercentage">Attendance percentage</option><option value="productivityIndex">Productivity</option></select></label>
            </div>
            <div className="mt-3 rounded-2xl border border-white/60 bg-white/70 px-3 py-2.5 text-xs text-slate-600">Ranking is sorted by <span className="font-semibold text-slate-900">{getRankingMetricLabel(response.filters.rankingMetric)}</span>. The score is attendance based and uses the SQL resolver.</div>
          </section>

          <SectionCard title="Performance ranking table" description={`${response.summary.filteredEmployees} employees in view for the selected timeline.`} className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(226,222,237,0.92)_0%,rgba(240,239,246,0.9)_100%)] shadow-[0_24px_54px_-34px_rgba(17,34,69,0.3)]">
            {errorText ? <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{errorText}</div> : null}
            <PerformanceIndexTable rows={response.data} loading={loading} page={page} pageSize={pageSize} onOpenDaily={loadDailyRows} />
            <PaginationControls page={page} pageSize={pageSize} totalItems={response.pagination.totalItems} totalPages={response.pagination.totalPages} busy={loading} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </SectionCard>

          {selectedRow ? (
            <SectionCard title={`Daily breakdown: ${selectedRow.name}`} description="Inspect each resolved day. Organization owners can create one official correction per past day." action={<button type="button" className="cta-secondary px-3 py-2 text-sm" onClick={() => { setSelectedRow(null); setDailyRows([]); }}><X className="h-4 w-4" /> Close</button>}>
              {dailyError ? <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{dailyError}</div> : null}
              {dailyLoading ? <div className="space-y-3">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton h-14 w-full" />)}</div> : (
                <div className="overflow-x-auto">
                  <table className="min-w-[1320px] text-left text-sm text-slate-600">
                    <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.22em] text-slate-400"><tr><th className="pb-3 pr-4">Date</th><th className="pb-3 pr-4">Status</th><th className="pb-3 pr-4">Expected</th><th className="pb-3 pr-4">Worked</th><th className="pb-3 pr-4">Absent</th><th className="pb-3 pr-4">Check-in</th><th className="pb-3 pr-4">Checkout</th><th className="pb-3 pr-4">Flags</th><th className="pb-3">Action</th></tr></thead>
                    <tbody className="divide-y divide-slate-100/80">
                      {dailyRows.map((day) => (
                        <tr key={day.workDate} className="hover:bg-white/50">
                          <td className="py-4 pr-4 font-semibold text-slate-900">{formatDateLabel(`${day.workDate}T00:00:00.000Z`)}</td>
                          <td className="py-4 pr-4"><div className="space-y-1"><StatusBadge label={prettyStatus(day.dayStatus)} tone={statusTone(day.dayStatus)} />{day.isCorrected ? <p className="text-xs font-semibold text-violet-700">Corrected</p> : null}{day.firstDayGrace ? <p className="text-xs font-semibold text-emerald-700">First-day grace</p> : null}</div></td>
                          <td className="py-4 pr-4">{day.expectedWorkFraction}</td>
                          <td className="py-4 pr-4">{day.workedFraction}</td>
                          <td className="py-4 pr-4">{day.absenceFraction}</td>
                          <td className="py-4 pr-4">{formatDateTimeLabel(day.checkInAt)}</td>
                          <td className="py-4 pr-4">{formatDateTimeLabel(day.checkOutAt)}</td>
                          <td className="py-4 pr-4 text-xs leading-5"><p>Late: {day.lateByMinutes}m, {prettyStatus(day.lateReviewStatus)}</p><p>Remote: {prettyStatus(day.remoteApprovalStatus)}</p><p>Missing checkout: {prettyStatus(day.missingCheckoutStatus)}</p></td>
                          <td className="py-4">{canCorrectRecords && !day.isCorrected ? <button type="button" className="cta-secondary px-3 py-2 text-xs" onClick={() => openCorrection(day)}><ShieldCheck className="h-4 w-4" /> Correct</button> : <span className="text-xs text-slate-400">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          ) : null}
        </>
      )}

      {correctionTarget && correctionForm ? (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/45 px-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[32px] border border-white/70 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.28em] text-emerald-600">Official correction</p><h2 className="font-display text-2xl tracking-[-0.05em] text-slate-950">Correct {correctionTarget.fullName} on {formatDateLabel(`${correctionTarget.workDate}T00:00:00.000Z`)}</h2><p className="mt-2 text-sm text-slate-500">This preserves the raw source records and creates one append-only official correction.</p></div><button type="button" className="cta-secondary px-3 py-2 text-sm" onClick={() => setCorrectionTarget(null)}><X className="h-4 w-4" /></button></div>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-400">Original</p><p className="mt-2 font-semibold text-slate-900">{prettyStatus(correctionTarget.dayStatus)}</p><p className="text-sm text-slate-500">Expected {correctionTarget.expectedWorkFraction}, worked {correctionTarget.workedFraction}, absent {correctionTarget.absenceFraction}</p><p className="text-sm text-slate-500">Tracked {correctionTarget.trackedMinutes} of {correctionTarget.expectedMinutes} minutes</p></div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-600">Corrected preview</p><p className="mt-2 font-semibold text-slate-900">{prettyStatus(correctionForm.dayStatus)}</p><p className="text-sm text-slate-600">Expected {correctionForm.expectedWorkFraction}, worked {correctionForm.workedFraction}, absent {correctionForm.absenceFraction}</p><p className="text-sm text-slate-600">Tracked {correctionForm.trackedMinutes} of {correctionForm.expectedMinutes} minutes</p></div>
            </div>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <label className="input-shell"><span className="input-label">Corrected status</span><select className="input-control" value={correctionForm.dayStatus} onChange={(event) => setCorrectionForm({ ...correctionForm, dayStatus: event.target.value })}>{CORRECTABLE_STATUSES.map((status) => <option key={status} value={status}>{prettyStatus(status)}</option>)}</select></label>
              <label className="input-shell"><span className="input-label">Expected fraction</span><input className="input-control" type="number" min="0" max="1" step="0.25" value={correctionForm.expectedWorkFraction} onChange={(event) => setCorrectionForm({ ...correctionForm, expectedWorkFraction: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Worked fraction</span><input className="input-control" type="number" min="0" max="1" step="0.25" value={correctionForm.workedFraction} onChange={(event) => setCorrectionForm({ ...correctionForm, workedFraction: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Absence fraction</span><input className="input-control" type="number" min="0" max="1" step="0.25" value={correctionForm.absenceFraction} onChange={(event) => setCorrectionForm({ ...correctionForm, absenceFraction: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Approved leave fraction</span><input className="input-control" type="number" min="0" max="1" step="0.25" value={correctionForm.approvedLeaveFraction} onChange={(event) => setCorrectionForm({ ...correctionForm, approvedLeaveFraction: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Half-day fraction</span><input className="input-control" type="number" min="0" max="1" step="0.25" value={correctionForm.halfDayFraction} onChange={(event) => setCorrectionForm({ ...correctionForm, halfDayFraction: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Expected minutes</span><input className="input-control" type="number" min="0" value={correctionForm.expectedMinutes} onChange={(event) => setCorrectionForm({ ...correctionForm, expectedMinutes: event.target.value })} /></label>
              <label className="input-shell"><span className="input-label">Tracked minutes</span><input className="input-control" type="number" min="0" value={correctionForm.trackedMinutes} onChange={(event) => setCorrectionForm({ ...correctionForm, trackedMinutes: event.target.value })} /></label>
            </div>
            <label className="input-shell mt-4"><span className="input-label">Correction reason</span><textarea className="input-control min-h-24" value={correctionForm.reason} onChange={(event) => setCorrectionForm({ ...correctionForm, reason: event.target.value })} placeholder="Explain why this official correction is necessary." /></label>
            <label className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><input type="checkbox" className="mt-1" checked={correctionForm.confirmed} onChange={(event) => setCorrectionForm({ ...correctionForm, confirmed: event.target.checked })} /><span><span className="font-semibold">I understand this correction can only be made once for this member and date.</span><br />It affects official reports while preserving raw records.</span></label>
            {dailyError ? <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"><AlertTriangle className="mr-2 inline h-4 w-4" />{dailyError}</div> : null}
            <div className="mt-6 flex justify-end gap-3"><button type="button" className="cta-secondary" onClick={() => setCorrectionTarget(null)}>Cancel</button><button type="button" className="cta-primary" onClick={() => void submitCorrection()} disabled={correctionSaving}><Save className="h-4 w-4" /> {correctionSaving ? "Saving..." : "Create official correction"}</button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
