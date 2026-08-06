"use client";

import {
  Activity,
  AlertTriangle,
  CalendarRange,
  Eye,
  Gauge,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trophy,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DataTable,
  EmptyState,
  FilterBar,
  FilterField,
  InlineAlert,
  MobileTableCard,
  MobileTableCards,
  PageContainer,
  PageHeader,
  PageLoadingSkeleton,
  SectionCard,
  StatCard,
  StatusBadge,
  TableSkeleton,
} from "@/components/app/ui";
import {
  formatDateLabel,
  formatDateTimeLabel,
  PaginationControls,
} from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  currentMonthRangeInTimeZone,
  type PerformanceIndexResponse,
  type PerformanceIndexRow,
  type PerformanceRankingMetric,
} from "@/lib/manager-reporting";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useWorkspaceSlice } from "@/lib/workspace-store";

/* ── Types ─────────────────────────────────────────────────── */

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

/* ── Constants ─────────────────────────────────────────────── */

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

/* ── Helpers ───────────────────────────────────────────────── */

function formatMetric(value: number, suffix = "") {
  const n = Number(value ?? 0);
  return `${Number.isFinite(n) ? n.toFixed(2) : "0.00"}${suffix}`;
}

function getRankingMetricLabel(metric: PerformanceRankingMetric) {
  if (metric === "attendancePercentage") return "Attendance %";
  if (metric === "productivityIndex") return "Productivity";
  return "Performance";
}

function prettyStatus(status: string | null | undefined) {
  return String(status ?? "unknown").replaceAll("_", " ");
}

function dayStatusTone(
  status: string,
): "success" | "warning" | "caution" | "danger" | "info" | "muted" {
  if (["present", "remote_approved", "late_excused", "half_day_present"].includes(status))
    return "success";
  if (["late", "late_pending"].includes(status)) return "caution";
  if (["remote_pending", "missing_checkout", "half_day_absent"].includes(status)) return "warning";
  if (["absent", "remote_rejected"].includes(status)) return "danger";
  if (["approved_leave", "holiday", "weekend"].includes(status)) return "info";
  return "muted";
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

interface AppliedTimeline {
  startDate: string;
  endDate: string;
}

/* ── Ranking Table ─────────────────────────────────────────── */

const RANK_COLUMN_WIDTH = "96px";
const EMPLOYEE_COLUMN_WIDTH = "150px";

function PerformanceIndexTable({
  rows,
  loading,
  page,
  pageSize,
  officeTimezone,
  onOpenDaily,
}: {
  rows: PerformanceIndexRow[];
  loading: boolean;
  page: number;
  pageSize: number;
  officeTimezone: string;
  onOpenDaily: (row: PerformanceIndexRow) => void;
}) {
  if (loading) return <TableSkeleton rows={8} />;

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
            <colgroup>
              <col style={{ width: RANK_COLUMN_WIDTH }} />
              <col style={{ width: EMPLOYEE_COLUMN_WIDTH }} />
              <col className="w-56" />
              <col className="w-48" />
              <col className="w-40" />
              <col className="w-44" />
            </colgroup>
            <thead className="border-b border-[var(--color-border)] text-[11px] uppercase tracking-[0.24em] text-[var(--color-muted-foreground)]">
              <tr>
                <th
                  className="sticky-col py-3 pr-4 align-middle font-semibold"
                  style={{ width: RANK_COLUMN_WIDTH, minWidth: RANK_COLUMN_WIDTH }}
                >
                  Rank
                </th>
                <th
                  className="sticky-col-2 py-3 pr-4 align-middle font-semibold"
                  style={{
                    left: RANK_COLUMN_WIDTH,
                    width: EMPLOYEE_COLUMN_WIDTH,
                    minWidth: EMPLOYEE_COLUMN_WIDTH,
                  }}
                >
                  Employee
                </th>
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
                <th className="py-3 pr-4 align-middle font-semibold">Performance</th>
                <th className="py-3 align-middle font-semibold">Daily</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {rows.map((row, index) => (
                <tr
                  key={row.userId}
                  className="transition-colors hover:bg-[var(--color-primary-muted)]/50"
                >
                  <td
                    className="sticky-col py-3.5 pr-4 font-semibold text-[var(--color-foreground)]"
                    style={{ width: RANK_COLUMN_WIDTH, minWidth: RANK_COLUMN_WIDTH }}
                  >
                    {(page - 1) * pageSize + index + 1}
                  </td>
                  <td
                    className="sticky-col-2 py-3.5 pr-4"
                    style={{
                      left: RANK_COLUMN_WIDTH,
                      width: EMPLOYEE_COLUMN_WIDTH,
                      minWidth: EMPLOYEE_COLUMN_WIDTH,
                    }}
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--color-foreground)]">{row.name}</p>
                      <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        {row.employeeId}
                      </p>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4">{row.designation ?? "Not assigned"}</td>
                  <td className="py-3.5 pr-4">{row.department ?? "Unassigned"}</td>
                  <td className="py-3.5 pr-4">
                    {formatDateLabel(row.joiningDate, officeTimezone)}
                  </td>
                  <td className="py-3.5 pr-4">
                    {formatDateLabel(row.effectiveStart, officeTimezone)}
                  </td>
                  <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                    {row.expectedWorkingDays}
                  </td>
                  <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                    {row.presentCount}
                  </td>
                  <td className="py-3.5 pr-4 font-medium text-[var(--color-caution-text)]">
                    {row.lateCount}
                  </td>
                  <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                    {row.halfDayCount}
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="space-y-0.5">
                      <p className="font-medium text-[var(--color-danger-text)]">
                        {row.absentCount}
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        No-show: {row.noShowCount}
                      </p>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4">{row.paidLeaveCount}</td>
                  <td className="py-3.5 pr-4">{row.sickLeaveCount}</td>
                  <td className="py-3.5 pr-4">{row.casualLeaveCount}</td>
                  <td className="py-3.5 pr-4">{row.unpaidLeaveCount}</td>
                  <td className="py-3.5 pr-4 font-medium text-[var(--color-foreground)]">
                    {formatMetric(row.totalWorkingHours)}
                  </td>
                  <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">
                    {formatMetric(row.attendancePercentage, "%")}
                  </td>
                  <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">
                    {formatMetric(row.productivityIndex, "%")}
                  </td>
                  <td className="py-3.5 pr-4 font-semibold text-[var(--color-success-text)]">
                    {formatMetric(row.performanceIndex, "%")}
                  </td>
                  <td className="py-3.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1.5 px-2.5 text-xs"
                      onClick={() => onOpenDaily(row)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Days
                    </Button>
                  </td>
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
              <span className="text-sm font-semibold text-[var(--color-primary-text)]">
                #{(page - 1) * pageSize + index + 1}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <p>
                <span className="block text-xs text-[var(--color-muted-foreground)]">
                  Attendance
                </span>
                <span className="font-semibold text-[var(--color-foreground)]">
                  {formatMetric(row.attendancePercentage, "%")}
                </span>
              </p>
              <p>
                <span className="block text-xs text-[var(--color-muted-foreground)]">
                  Performance
                </span>
                <span className="font-semibold text-[var(--color-foreground)]">
                  {formatMetric(row.performanceIndex, "%")}
                </span>
              </p>
            </div>
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1.5 text-xs"
                onClick={() => onOpenDaily(row)}
              >
                <Eye className="h-3.5 w-3.5" />
                View daily breakdown
              </Button>
            </div>
          </MobileTableCard>
        ))}
      </MobileTableCards>
    </>
  );
}

/* ── Main Component ────────────────────────────────────────── */

export default function PerformanceIndexClient() {
  const office = useWorkspaceSlice("office");
  const workspaceTimezone = office.timezone || "Asia/Dhaka";
  const { startDate: initialStartDate, endDate: initialEndDate } = currentMonthRangeInTimeZone(
    new Date(),
    workspaceTimezone,
  );

  /* Ranking state */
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
  const deferredSearch = useDebouncedValue(search.trim(), 300);
  const timelineWasEditedRef = useRef(false);

  /* Daily breakdown state */
  const [selectedRow, setSelectedRow] = useState<PerformanceIndexRow | null>(null);
  const [dailyRows, setDailyRows] = useState<PerformanceDayRow[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyError, setDailyError] = useState("");
  const dailyBreakdownRef = useRef<HTMLDivElement | null>(null);

  /* Correction state */
  const [correctionTarget, setCorrectionTarget] = useState<PerformanceDayRow | null>(null);
  const [correctionForm, setCorrectionForm] = useState<CorrectionForm | null>(null);
  const [correctionSaving, setCorrectionSaving] = useState(false);

  const canCorrectRecords = useMemo(
    () => response.permissions?.canCorrectRecords ?? false,
    [response.permissions],
  );
  const officeTimezone = response.filters.officeTimezone || workspaceTimezone;

  /* The server snapshot carries a seed timezone. Rebase its untouched month
   * default once the hydrated office slice supplies the authoritative zone. */
  useEffect(() => {
    if (timelineWasEditedRef.current) return;
    const hydratedRange = currentMonthRangeInTimeZone(new Date(), workspaceTimezone);
    setDraftStartDate(hydratedRange.startDate);
    setDraftEndDate(hydratedRange.endDate);
  }, [workspaceTimezone]);

  /* Reset page on filter change */
  useEffect(() => {
    setPage(1);
  }, [deferredSearch, department, designation, rankingMetric, pageSize, appliedTimeline]);

  /* Load performance index */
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
        if (deferredSearch) query.set("search", deferredSearch);
        if (department !== "all") query.set("department", department);
        if (designation !== "all") query.set("designation", designation);

        const result = await fetch(`/api/manager/performance-index?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await result.json()) as PerformanceIndexResponse & { error?: string };
        if (!result.ok) throw new Error(data.error || "Failed to load the performance index.");
        setResponse(data);
        setPage((p) => Math.min(p, Math.max(1, data.pagination.totalPages)));
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setErrorText(
          error instanceof Error ? error.message : "Failed to load the performance index.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadPerformanceIndex();
    return () => controller.abort();
  }, [
    appliedTimeline,
    deferredSearch,
    department,
    designation,
    rankingMetric,
    page,
    pageSize,
    refreshKey,
  ]);

  /* Load daily breakdown */
  const dailyRequestRef = useRef(0);
  const loadDailyRows = async (row: PerformanceIndexRow) => {
    const requestId = ++dailyRequestRef.current;
    setSelectedRow(row);
    setDailyRows([]);
    setDailyError("");
    if (!appliedTimeline) return;
    setDailyLoading(true);
    try {
      const query = new URLSearchParams({
        membershipId: row.membershipId ?? "",
        startDate: appliedTimeline.startDate,
        endDate: appliedTimeline.endDate,
      });
      const result = await fetch(`/api/manager/performance-index/daily?${query.toString()}`, {
        cache: "no-store",
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Failed to load daily rows.");
      if (requestId !== dailyRequestRef.current) return;
      setDailyRows((data.data ?? data.rows ?? []) as PerformanceDayRow[]);
    } catch (error: unknown) {
      if (requestId !== dailyRequestRef.current) return;
      setDailyError(error instanceof Error ? error.message : "Failed to load daily breakdown.");
    } finally {
      if (requestId === dailyRequestRef.current) setDailyLoading(false);
    }
  };

  /* Open correction form */
  const openCorrection = (day: PerformanceDayRow) => {
    setCorrectionTarget(day);
    setCorrectionForm(correctionInitial(day));
    setDailyError("");
  };

  useEffect(() => {
    if (!selectedRow || !dailyBreakdownRef.current) return;
    dailyBreakdownRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedRow]);

  /* Submit correction */
  const submitCorrection = async () => {
    if (!correctionTarget || !correctionForm) return;
    if (!correctionForm.reason.trim()) {
      setDailyError("A correction reason is required.");
      return;
    }
    if (!correctionForm.confirmed) {
      setDailyError("Please confirm you understand this correction can only be made once.");
      return;
    }
    setCorrectionSaving(true);
    setDailyError("");
    try {
      const result = await fetch("/api/manager/performance-index/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          membershipId: correctionTarget.membershipId,
          workDate: correctionTarget.workDate,
          dayStatus: correctionForm.dayStatus,
          expectedWorkFraction: Number(correctionForm.expectedWorkFraction),
          workedFraction: Number(correctionForm.workedFraction),
          absenceFraction: Number(correctionForm.absenceFraction),
          approvedLeaveFraction: Number(correctionForm.approvedLeaveFraction),
          halfDayFraction: Number(correctionForm.halfDayFraction),
          expectedMinutes: Number(correctionForm.expectedMinutes),
          trackedMinutes: Number(correctionForm.trackedMinutes),
          reason: correctionForm.reason.trim(),
        }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Failed to create correction.");
      setCorrectionTarget(null);
      setCorrectionForm(null);
      if (selectedRow) void loadDailyRows(selectedRow);
      setRefreshKey((c) => c + 1);
    } catch (error: unknown) {
      setDailyError(error instanceof Error ? error.message : "Failed to create correction.");
    } finally {
      setCorrectionSaving(false);
    }
  };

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
    setAppliedTimeline({ startDate: draftStartDate, endDate: draftEndDate });
    setSelectedRow(null);
    setDailyRows([]);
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
    setSelectedRow(null);
    setDailyRows([]);
  };

  const timelineLabel = appliedTimeline
    ? `${formatDateLabel(appliedTimeline.startDate, officeTimezone)} to ${formatDateLabel(appliedTimeline.endDate, officeTimezone)}`
    : "No timeline selected";

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Manager reporting"
        title="Performance index ranking"
        description="Select a reporting timeline first, then inspect the ranking and apply compact filters on that result set. Office hours and expected working days are calculated automatically."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((c) => c + 1)}
            disabled={!appliedTimeline}
          >
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      {/* Timeline selector */}
      <SectionCard
        title="Timeline selection"
        description="Choose the reporting period. The system automatically calculates office hours and expected working days from workspace settings."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {appliedTimeline && (
              <Button type="button" variant="ghost" size="sm" onClick={clearTimeline}>
                Reset timeline
              </Button>
            )}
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
            <Input
              id="perf-start"
              type="date"
              value={draftStartDate}
              onChange={(e) => {
                timelineWasEditedRef.current = true;
                setDraftStartDate(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="perf-end">End date</Label>
            <Input
              id="perf-end"
              type="date"
              value={draftEndDate}
              onChange={(e) => {
                timelineWasEditedRef.current = true;
                setDraftEndDate(e.target.value);
              }}
            />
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
          {/* Summary stat cards */}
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
            <StatCard
              label="Avg performance index"
              value={formatMetric(response.summary.averagePerformanceIndex, "%")}
              icon={Gauge}
              tone="brand"
              featured
            />
            <StatCard
              label="Avg productivity index"
              value={formatMetric(response.summary.averageProductivityIndex, "%")}
              icon={Activity}
              tone="sky"
              featured
            />
          </div>

          {/* Compact filters */}
          <SectionCard
            title="Compact filters"
            description="Search and slice the ranking on the selected timeline."
            action={
              <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            }
          >
            <FilterBar className="border-0 bg-transparent p-0">
              <FilterField label="Search" minWidth="12rem">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search employees"
                    className="pl-9"
                  />
                </div>
              </FilterField>

              <FilterField label="Department" shrink minWidth="10rem">
                <select
                  className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm"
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
              </FilterField>

              <FilterField label="Designation" shrink minWidth="10rem">
                <select
                  className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm"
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
              </FilterField>

              <FilterField label="Rank by" shrink minWidth="10rem">
                <select
                  className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm"
                  value={rankingMetric}
                  onChange={(e) => setRankingMetric(e.target.value as PerformanceRankingMetric)}
                >
                  <option value="performanceIndex">Performance index</option>
                  <option value="attendancePercentage">Attendance percentage</option>
                  <option value="productivityIndex">Productivity index</option>
                </select>
              </FilterField>
            </FilterBar>

            <p className="mt-3 text-xs text-[var(--color-muted-foreground)]">
              Ranking is sorted by{" "}
              <span className="font-semibold text-[var(--color-foreground)]">
                {getRankingMetricLabel(response.filters.rankingMetric)}
              </span>
              . Attendance uses the point-based penalty system; productivity uses tracked hours
              against effective expected hours.
            </p>
          </SectionCard>

          {/* Ranking table */}
          <SectionCard
            title="Performance ranking table"
            description={`${response.summary.filteredEmployees} employees in view for the selected timeline. Performance index is the average of point-based attendance percentage and productivity index.`}
          >
            {errorText && <InlineAlert tone="danger">{errorText}</InlineAlert>}

            <PerformanceIndexTable
              rows={response.data}
              loading={loading}
              page={page}
              pageSize={pageSize}
              officeTimezone={officeTimezone}
              onOpenDaily={loadDailyRows}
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

          {/* Daily breakdown */}
          {selectedRow && (
            <div ref={dailyBreakdownRef}>
              <SectionCard
                title={`Daily breakdown: ${selectedRow.name}`}
                description="Each resolved working day for the selected period. Organization owners can create one official correction per past day."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedRow(null);
                      setDailyRows([]);
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                    Close
                  </Button>
                }
              >
                {dailyError && <InlineAlert tone="danger">{dailyError}</InlineAlert>}

                {dailyLoading ? (
                  <TableSkeleton rows={6} />
                ) : dailyRows.length === 0 ? (
                  <EmptyState
                    title="No daily rows found"
                    description="No resolved days were found for this employee in the selected period."
                  />
                ) : (
                  <DataTable
                    hint="Scroll horizontally to see all day detail columns."
                    stickyHeader={false}
                  >
                    <table className="text-left text-sm text-[var(--color-muted-foreground)]">
                      <thead className="border-b border-[var(--color-border)] text-[11px] uppercase tracking-[0.22em] text-[var(--color-muted-foreground)]">
                        <tr>
                          <th className="py-3 pr-4 align-middle font-semibold">Date</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Status</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Expected</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Worked</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Absent</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Check-in</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Check-out</th>
                          <th className="py-3 pr-4 align-middle font-semibold">Flags</th>
                          {canCorrectRecords && (
                            <th className="py-3 align-middle font-semibold">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {dailyRows.map((day) => (
                          <tr
                            key={day.workDate}
                            className="transition-colors hover:bg-[var(--color-primary-muted)]/40"
                          >
                            <td className="py-3.5 pr-4 font-semibold text-[var(--color-foreground)]">
                              {formatDateLabel(day.workDate, officeTimezone)}
                            </td>
                            <td className="py-3.5 pr-4">
                              <div className="space-y-1">
                                <StatusBadge
                                  label={prettyStatus(day.dayStatus)}
                                  tone={dayStatusTone(day.dayStatus)}
                                />
                                {day.isCorrected && (
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-primary-text)]">
                                    Corrected
                                  </p>
                                )}
                                {day.firstDayGrace && (
                                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--color-success-text)]">
                                    First-day grace
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 pr-4">{day.expectedWorkFraction}</td>
                            <td className="py-3.5 pr-4">{day.workedFraction}</td>
                            <td className="py-3.5 pr-4">{day.absenceFraction}</td>
                            <td className="py-3.5 pr-4">
                              {formatDateTimeLabel(day.checkInAt, officeTimezone)}
                            </td>
                            <td className="py-3.5 pr-4">
                              {formatDateTimeLabel(day.checkOutAt, officeTimezone)}
                            </td>
                            <td className="py-3.5 pr-4 text-xs leading-5">
                              <p>
                                Late: {day.lateByMinutes}m, {prettyStatus(day.lateReviewStatus)}
                              </p>
                              <p>Remote: {prettyStatus(day.remoteApprovalStatus)}</p>
                              <p>Missing checkout: {prettyStatus(day.missingCheckoutStatus)}</p>
                            </td>
                            {canCorrectRecords && (
                              <td className="py-3.5">
                                {!day.isCorrected ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 gap-1.5 px-2.5 text-xs"
                                    onClick={() => openCorrection(day)}
                                  >
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    Correct
                                  </Button>
                                ) : (
                                  <span className="text-xs text-[var(--color-muted-foreground)]">
                                    —
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </DataTable>
                )}
              </SectionCard>
            </div>
          )}
        </>
      )}

      {/* Correction dialog */}
      <Dialog
        open={Boolean(correctionTarget && correctionForm)}
        onOpenChange={(open) => {
          if (!open) {
            setCorrectionTarget(null);
            setCorrectionForm(null);
            setDailyError("");
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Official correction</DialogTitle>
            <DialogDescription>
              {correctionTarget
                ? `Correct ${correctionTarget.fullName} on ${formatDateLabel(correctionTarget.workDate, officeTimezone)}. This creates one append-only official correction while preserving raw records.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {correctionTarget && correctionForm && (
            <div className="space-y-4">
              {/* Before / after preview */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                    Original
                  </p>
                  <p className="mt-2 font-semibold text-[var(--color-foreground)]">
                    {prettyStatus(correctionTarget.dayStatus)}
                  </p>
                  <p className="text-sm text-[var(--color-muted-foreground)]">
                    Expected {correctionTarget.expectedWorkFraction}, worked{" "}
                    {correctionTarget.workedFraction}, absent {correctionTarget.absenceFraction}
                  </p>
                  <p className="text-sm text-[var(--color-muted-foreground)]">
                    Tracked {correctionTarget.trackedMinutes} of {correctionTarget.expectedMinutes}{" "}
                    min
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-primary-text)]">
                    Corrected preview
                  </p>
                  <p className="mt-2 font-semibold text-[var(--color-foreground)]">
                    {prettyStatus(correctionForm.dayStatus)}
                  </p>
                  <p className="text-sm text-[var(--color-muted-foreground)]">
                    Expected {correctionForm.expectedWorkFraction}, worked{" "}
                    {correctionForm.workedFraction}, absent {correctionForm.absenceFraction}
                  </p>
                  <p className="text-sm text-[var(--color-muted-foreground)]">
                    Tracked {correctionForm.trackedMinutes} of {correctionForm.expectedMinutes} min
                  </p>
                </div>
              </div>

              {/* Form fields */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="corr-status">Corrected status</Label>
                  <select
                    id="corr-status"
                    className="h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] sm:text-sm"
                    value={correctionForm.dayStatus}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, dayStatus: e.target.value })
                    }
                  >
                    {CORRECTABLE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {prettyStatus(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-exp">Expected fraction</Label>
                  <Input
                    id="corr-exp"
                    type="number"
                    min="0"
                    max="1"
                    step="0.25"
                    value={correctionForm.expectedWorkFraction}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, expectedWorkFraction: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-wkd">Worked fraction</Label>
                  <Input
                    id="corr-wkd"
                    type="number"
                    min="0"
                    max="1"
                    step="0.25"
                    value={correctionForm.workedFraction}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, workedFraction: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-abs">Absence fraction</Label>
                  <Input
                    id="corr-abs"
                    type="number"
                    min="0"
                    max="1"
                    step="0.25"
                    value={correctionForm.absenceFraction}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, absenceFraction: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-lv">Approved leave fraction</Label>
                  <Input
                    id="corr-lv"
                    type="number"
                    min="0"
                    max="1"
                    step="0.25"
                    value={correctionForm.approvedLeaveFraction}
                    onChange={(e) =>
                      setCorrectionForm({
                        ...correctionForm,
                        approvedLeaveFraction: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-hd">Half-day fraction</Label>
                  <Input
                    id="corr-hd"
                    type="number"
                    min="0"
                    max="1"
                    step="0.25"
                    value={correctionForm.halfDayFraction}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, halfDayFraction: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-em">Expected minutes</Label>
                  <Input
                    id="corr-em"
                    type="number"
                    min="0"
                    value={correctionForm.expectedMinutes}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, expectedMinutes: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="corr-tm">Tracked minutes</Label>
                  <Input
                    id="corr-tm"
                    type="number"
                    min="0"
                    value={correctionForm.trackedMinutes}
                    onChange={(e) =>
                      setCorrectionForm({ ...correctionForm, trackedMinutes: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="corr-reason">Correction reason</Label>
                <Textarea
                  id="corr-reason"
                  className="min-h-[5rem]"
                  value={correctionForm.reason}
                  onChange={(e) => setCorrectionForm({ ...correctionForm, reason: e.target.value })}
                  placeholder="Explain why this official correction is necessary."
                />
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] p-4 text-sm text-[var(--color-warning-text)]">
                <input
                  type="checkbox"
                  className="mt-0.5 shrink-0 accent-[var(--color-primary)]"
                  checked={correctionForm.confirmed}
                  onChange={(e) =>
                    setCorrectionForm({ ...correctionForm, confirmed: e.target.checked })
                  }
                />
                <span>
                  <span className="font-semibold">
                    I understand this correction can only be made once for this member and date.
                  </span>{" "}
                  It affects official reports while preserving raw records.
                </span>
              </label>

              {dailyError && (
                <InlineAlert tone="danger">
                  <AlertTriangle className="mr-2 inline h-4 w-4" />
                  {dailyError}
                </InlineAlert>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCorrectionTarget(null);
                setCorrectionForm(null);
                setDailyError("");
              }}
            >
              Cancel
            </Button>
            <Button disabled={correctionSaving} onClick={() => void submitCorrection()}>
              <Save className="h-3.5 w-3.5" />
              {correctionSaving ? "Saving..." : "Create official correction"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
