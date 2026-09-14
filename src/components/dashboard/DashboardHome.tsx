"use client";

import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Inbox,
  KeyRound,
  MapPin,
  Megaphone,
  MessageSquareShare,
  RefreshCw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  MetricStrip,
  PageContainer,
  PageHeader,
  PageLoadingSkeleton,
  SectionCard,
  StatCard,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { formatDateKeyInTimeZone } from "@/lib/manager-reporting";
import { DASHBOARD_SPLASH_PENDING_KEY } from "@/lib/session-lifecycle";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import { isWorkspaceInUse } from "@/lib/workspace-onboarding";
import { shouldRequireAttendanceReason } from "@/lib/workspace-policy";
import {
  type AttendanceStatus,
  updateWorkspaceSnapshot,
  useWorkspaceSlice,
} from "@/lib/workspace-store";

/* ── Lazy analytics ──────────────────────────────────────── */
const CommandCenterAnalytics = dynamic(
  () => import("@/components/dashboard/CommandCenterAnalytics"),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-5">
        <Card className="h-[360px] animate-pulse" />
        <Card className="h-[320px] animate-pulse" />
      </div>
    ),
  },
);

const EmployeePersonalAnalytics = dynamic(
  () => import("@/components/dashboard/EmployeePersonalAnalytics"),
  {
    ssr: false,
    loading: () => <Card className="h-[320px] animate-pulse" />,
  },
);

/* ── Constants ───────────────────────────────────────────── */

const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  remote: "Remote",
  late: "Late",
  on_leave: "On Leave",
  absent: "Absent",
};

const CHECKIN_OPTIONS: {
  status: AttendanceStatus;
  label: string;
  icon: typeof MapPin;
  description: string;
}[] = [
  { status: "present", label: "Office", icon: MapPin, description: "Working from the office" },
  { status: "remote", label: "Remote", icon: CalendarClock, description: "Working from home" },
];

type DashboardDayMetrics = {
  expectedUnits: number;
  present: number;
  late: number;
  remote: number;
  onSite: number;
  onLeave: number;
  absent: number;
  workedUnits: number;
  checkInCount: number;
};

function numeric(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function metricsFromEodPayload(payload: unknown): DashboardDayMetrics | null {
  const data = payload as {
    summary?: any;
    eod?: { current_snapshot?: any; snapshot?: any };
  } | null;
  const snap = data?.eod?.current_snapshot ?? data?.summary ?? data?.eod?.snapshot;
  const attendance = snap?.attendance;
  if (!attendance) return null;
  const present = numeric(attendance.present_count);
  const late = numeric(attendance.late_count);
  const remote = numeric(attendance.remote_count);
  const workedUnits = numeric(attendance.worked_units) || present;
  return {
    expectedUnits: numeric(attendance.expected_work_units),
    present,
    late,
    remote,
    onSite: Math.max(0, present - late - remote),
    onLeave: numeric(attendance.approved_leave_units),
    absent: numeric(attendance.absent_units),
    workedUnits,
    checkInCount: present,
  };
}

function buildPersonalAttendanceTrend(
  myAttendance: Array<{ date: string; status: string }>,
  timeZone: string,
  now = new Date(),
) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getTime() - (6 - index) * 86400000);
    const key = formatDateKeyInTimeZone(date, timeZone);
    const record = myAttendance.find((entry) => entry.date === key);
    const logged = record ? 1 : 0;
    return {
      day: date.toLocaleDateString("en-US", { timeZone, weekday: "short" }),
      logged,
      score: logged,
      status: record ? (STATUS_LABEL[record.status] ?? record.status) : "No record",
    };
  });
}

function formatOfficeTime(value: string | undefined, timeZone: string) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ── Count-up for headline metrics ───────────────────────── */
// Eases a number from its previous value to the target (ease-out-quart).
// Honors prefers-reduced-motion by jumping straight to the target.
function useCountUp(target: number, durationMs = 700) {
  // Start at 0 so the first mount actually eases up to the target; fromRef
  // then tracks the last settled value so later updates ease prev → new.
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") {
      setDisplay(target);
      return;
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const from = fromRef.current;
    if (reduce || from === target) {
      fromRef.current = target;
      setDisplay(target);
      return;
    }

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 4;
      const value = Math.round(from + (target - from) * eased);
      setDisplay(value);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return display;
}

/* ── Invite code: copy + refresh ─────────────────────────── */
// Shared by the first-run hero and the sidebar invite card so copy and
// refresh behave identically wherever the code is shown.
function useInviteCode(
  inviteCode: string,
  canRefresh: boolean,
  onRefresh: () => Promise<string | null>,
) {
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const code = inviteCode && inviteCode !== "______" ? inviteCode : "______";
  const hasCode = code !== "______";

  const copyCode = useCallback(async () => {
    if (!hasCode) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }, [code, hasCode]);

  const refreshCode = useCallback(async () => {
    if (!canRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [canRefresh, refreshing, onRefresh]);

  return { code, hasCode, copied, copyCode, refreshing, refreshCode };
}

/* ── Drawn check — quiet completion mark ─────────────────── */
function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7" pathLength={1} className="animate-draw-check" />
    </svg>
  );
}

/* ── Attendance check-in widget ──────────────────────────── */

function AttendancePulse({
  myAttendanceToday,
  requireRemoteReason,
  requireLateReason,
  timeZone,
  role,
  onCheckedIn,
}: {
  myAttendanceToday: { status: string; checkIn?: string } | undefined;
  requireRemoteReason: boolean;
  requireLateReason: boolean;
  timeZone: string;
  role?: string | null;
  onCheckedIn: (status: AttendanceStatus, note?: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const checkedIn = Boolean(myAttendanceToday);
  const needsReason =
    selectedStatus !== null &&
    shouldRequireAttendanceReason(role, selectedStatus, {
      requireRemoteReason,
      requireLateReason,
    });

  const handleSubmit = async () => {
    if (!selectedStatus) {
      setError("Choose a status first.");
      return;
    }
    if (needsReason && !reason.trim()) {
      setError("Please add a brief reason.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onCheckedIn(selectedStatus, reason.trim() || undefined);
      setExpanded(false);
      setSelectedStatus(null);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to check in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
              Attendance
            </p>
            <p className="text-lg font-semibold text-[var(--color-foreground)]">
              {checkedIn ? "You're checked in" : "Check in for today"}
            </p>
          </div>
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              checkedIn
                ? "bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                : "bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
            )}
          >
            <ClipboardCheck className="h-4 w-4" />
          </span>
        </div>

        {checkedIn ? (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-3 py-2.5 text-sm text-[var(--color-success-text)]">
            <DrawnCheck className="h-4 w-4 shrink-0" />
            <span>
              {STATUS_LABEL[myAttendanceToday!.status] ?? "Checked in"}
              {myAttendanceToday?.checkIn
                ? ` · ${formatOfficeTime(myAttendanceToday.checkIn, timeZone)}`
                : ""}
            </span>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {!expanded ? (
              <Button className="w-full" onClick={() => setExpanded(true)}>
                <Zap className="h-4 w-4" />
                Open check-in
              </Button>
            ) : (
              <div className="animate-scale-in space-y-3 rounded-lg border border-[var(--color-border)] p-3">
                <div className="grid grid-cols-2 gap-2">
                  {CHECKIN_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.status}
                        type="button"
                        onClick={() => {
                          setSelectedStatus(opt.status);
                          setError("");
                        }}
                        className={cn(
                          "flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left text-xs transition-all",
                          selectedStatus === opt.status
                            ? "border-[var(--color-primary)] bg-[var(--color-primary)]/5 text-[var(--color-primary-text)] ring-2 ring-[var(--color-primary)]/20"
                            : "border-[var(--color-border)] hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-accent)]",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span className="font-semibold">{opt.label}</span>
                        <span className="text-[var(--color-muted-foreground)]">
                          {opt.description}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {needsReason && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-[var(--color-muted-foreground)]">
                      {selectedStatus === "late"
                        ? "Reason for being late"
                        : "Reason for remote work"}
                    </p>
                    <Textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={
                        selectedStatus === "late"
                          ? "Why are you late today?"
                          : "Why are you working remotely?"
                      }
                      className="min-h-[3.5rem]"
                    />
                  </div>
                )}

                {error ? (
                  <p className="rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-xs text-[var(--color-danger-text)]">
                    {error}
                  </p>
                ) : null}

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setExpanded(false);
                      setSelectedStatus(null);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    className="flex-[2]"
                    disabled={busy || !selectedStatus}
                    onClick={handleSubmit}
                  >
                    {busy ? "Submitting..." : "Submit"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <Link
          href="/attendance"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary-text)] hover:underline"
        >
          Full history
          <ArrowRight className="h-3 w-3" />
        </Link>
      </CardContent>
    </Card>
  );
}

/* ── Manager daily summary card ──────────────────────────── */

function ManagerDailySummary({
  reportDate,
  officeName,
  presentToday,
  lateToday,
  remoteToday,
  absentToday,
  pendingTasks,
  urgentTasks,
  blockedTasks,
  meetingsToday,
  openIssues,
}: {
  reportDate: string;
  officeName: string;
  presentToday: number;
  lateToday: number;
  remoteToday: number;
  absentToday: number;
  pendingTasks: number;
  urgentTasks: number;
  blockedTasks: number;
  meetingsToday: number;
  openIssues: number;
}) {
  const [copied, setCopied] = useState(false);
  const reportText = `Daily Summary: ${reportDate}
Office: ${officeName || "Workspace"}
Attendance: ${presentToday} present (${lateToday} late, ${remoteToday} remote), ${absentToday} absent
Tasks: ${pendingTasks} pending, ${urgentTasks} urgent, ${blockedTasks} blocked
Meetings: ${meetingsToday} scheduled today
Issues: ${openIssues} open`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-sm font-semibold">Daily briefing</CardTitle>
          <Button variant="outline" size="sm" onClick={handleCopy} className="h-7 px-2.5 text-xs">
            {copied ? (
              <CheckCircle2 className="mr-1.5 h-3 w-3" />
            ) : (
              <Copy className="mr-1.5 h-3 w-3" />
            )}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Only what isn't already shown in the Operations card above. */}
        <MetricStrip
          metrics={[
            { label: "Meetings", value: meetingsToday, tone: meetingsToday > 0 ? "info" : "muted" },
            {
              label: "Urgent tasks",
              value: urgentTasks,
              tone: urgentTasks > 0 ? "danger" : "muted",
            },
            { label: "Blocked", value: blockedTasks, tone: blockedTasks > 0 ? "warning" : "muted" },
          ]}
        />
        <p className="text-xs leading-relaxed text-[var(--color-muted-foreground)]">
          Copy a plain-text summary of today (attendance, tasks, meetings, issues) to paste into
          chat or email.
        </p>
      </CardContent>
    </Card>
  );
}

/* ── Operations pulse ────────────────────────────────────── */

function ManagerOperationsPulse({
  workedRate,
  checkInCoverage,
  lateToday,
  remoteToday,
  leaveToday,
  absentToday,
  pendingTasks,
  openIssues,
}: {
  workedRate: number;
  checkInCoverage: number;
  lateToday: number;
  remoteToday: number;
  leaveToday: number;
  absentToday: number;
  pendingTasks: number;
  openIssues: number;
}) {
  const coverageTone =
    checkInCoverage >= 75 ? "success" : checkInCoverage >= 50 ? "warning" : "danger";
  const animatedCoverage = useCountUp(Math.round(checkInCoverage));
  const animatedWorked = useCountUp(Math.round(workedRate));
  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        {/* Primary — the two numbers a manager checks first */}
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--color-muted-foreground)]">
              Check-in coverage
            </p>
            <p className="mt-1 text-4xl font-bold leading-none tracking-tight tabular-nums text-[var(--color-foreground)]">
              {animatedCoverage}
              <span className="text-2xl font-semibold text-[var(--color-muted-foreground)]">%</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Worked rate</p>
            <p className="mt-1 text-4xl font-bold leading-none tracking-tight tabular-nums text-[var(--color-primary-text)]">
              {animatedWorked}
              <span className="text-2xl font-semibold text-[var(--color-primary-text)]">%</span>
            </p>
          </div>
        </div>
        <Progress value={checkInCoverage} className="mt-4 h-2" tone={coverageTone} />

        {/* Secondary — today's attendance breakdown */}
        <MetricStrip
          className="mt-4"
          metrics={[
            {
              label: "Late",
              value: lateToday,
              tone: lateToday > 0 ? "caution" : "muted",
              href: "/attendance-tracker?status=late",
            },
            {
              label: "Remote",
              value: remoteToday,
              tone: remoteToday > 0 ? "info" : "muted",
              href: "/attendance-tracker?status=remote",
            },
            {
              label: "On leave",
              value: leaveToday,
              tone: "muted",
              href: "/attendance-tracker?status=on_leave",
            },
            {
              label: "Absent",
              value: absentToday,
              tone: absentToday > 0 ? "danger" : "muted",
              href: "/attendance-tracker?status=absent",
            },
          ]}
        />

        {/* Tertiary — open workload, set apart from the attendance read */}
        <div className="mt-5 grid gap-3 border-t border-[var(--color-border)] pt-5 sm:grid-cols-2">
          <StatCard
            label="Pending tasks"
            value={String(pendingTasks)}
            icon={ClipboardCheck}
            tone="amber"
            featured={pendingTasks > 0}
          />
          <StatCard
            label="Open issues"
            value={String(openIssues)}
            icon={ShieldAlert}
            tone="rose"
            featured={openIssues > 0}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Manager inbox card ──────────────────────────────────── */

function ManagerInboxCard() {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadInbox() {
      try {
        const response = await fetch("/api/manager/inbox/summary", { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load inbox summary");
        const data = await response.json();
        const nextCount = data.total ?? data.unseenCount ?? 0;
        if (!cancelled) {
          setCount(nextCount);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInbox();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadInbox();
    }, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void loadInbox();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const hasItems = !loading && !error && count > 0;
  const isClear = !loading && !error && count === 0;
  return (
    <Link href="/inbox">
      <Card
        className={cn(
          "card-interactive",
          hasItems && "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
        )}
      >
        <CardContent className="flex items-center justify-between gap-4 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                hasItems
                  ? "bg-[var(--color-warning)] text-[var(--color-warning-foreground)]"
                  : isClear
                    ? "bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                    : "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]",
              )}
            >
              {isClear ? <DrawnCheck className="h-5 w-5" /> : <Inbox className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p
                  className={cn(
                    "text-xs font-semibold uppercase tracking-wider",
                    hasItems
                      ? "text-[var(--color-warning-text)]"
                      : "text-[var(--color-muted-foreground)]",
                  )}
                >
                  Manager inbox
                </p>
                {hasItems && (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-warning)] opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-warning)]" />
                  </span>
                )}
              </div>
              <p
                className={cn(
                  "truncate text-base font-semibold",
                  hasItems ? "text-[var(--color-warning-text)]" : "text-[var(--color-foreground)]",
                )}
              >
                {loading
                  ? "Checking inbox..."
                  : error
                    ? "Couldn't load inbox — retry"
                    : count === 0
                      ? "All caught up"
                      : `${count} update${count === 1 ? "" : "s"} need attention`}
              </p>
              <p className="text-sm text-[var(--color-muted-foreground)]">
                Review joins, leave, attendance, and complaints.
              </p>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--color-primary-text)]">
            Open inbox
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

/* ── Owner attendance notice ─────────────────────────────── */

function OwnerAttendanceNotice() {
  return (
    <Card>
      <CardContent className="p-5 space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-success-text)]">
            Attendance
          </p>
          <p className="font-semibold text-[var(--color-foreground)]">
            You are exempt from check-in
          </p>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Use Attendance Tracker to monitor employee and manager attendance.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/attendance-tracker">
            Open tracker
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/* ── Invite code card ────────────────────────────────────── */

function ManagerInviteCodeCard({
  inviteCode,
  canRefresh,
  onRefresh,
}: {
  inviteCode: string;
  canRefresh: boolean;
  onRefresh: () => Promise<string | null>;
}) {
  const { code, hasCode, copied, copyCode, refreshing, refreshCode } = useInviteCode(
    inviteCode,
    canRefresh,
    onRefresh,
  );

  return (
    <Card className="border-[var(--color-primary-border)]">
      <CardContent className="p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary-text)]">
              Invite code
            </p>
            <p className="font-semibold text-[var(--color-foreground)]">Invite employees</p>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              Share this code with employees to request access.
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-office-purple)] text-white shadow-sm">
            <KeyRound className="h-4 w-4" />
          </span>
        </div>

        <div className="rounded-lg border border-dashed border-[var(--color-primary)]/40 bg-white/60 py-3 text-center shadow-inner">
          <p className="font-mono text-xl font-bold tracking-[0.25em] text-[var(--color-primary-text)]">
            {code}
          </p>
        </div>

        <div className="flex gap-2">
          <Button size="sm" className="flex-1" disabled={!hasCode} onClick={copyCode}>
            {copied ? (
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <Copy className="mr-1.5 h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy code"}
          </Button>
          {canRefresh && (
            <Button
              variant="outline"
              size="sm"
              className="w-9 border-[var(--color-primary-border)] bg-white/75 px-0 hover:bg-white"
              disabled={refreshing}
              onClick={refreshCode}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Manager first-run activation ────────────────────────── */
// Shown only while the workspace is genuinely empty (no team has joined
// and nothing has been logged). State is derived from the snapshot, so the
// panel retires itself the moment real activity exists — no flag to manage,
// and a manager never sees it twice.

function FirstRunTimeline() {
  const steps = [
    {
      title: "Share your invite code",
      detail: "Send it to the people you want in this workspace.",
      state: "active" as const,
    },
    {
      title: "Your team joins",
      detail: "Each request lands in your inbox for you to approve.",
      state: "pending" as const,
    },
    {
      title: "The day fills in here",
      detail: "Attendance, tasks, and meetings replace this panel.",
      state: "pending" as const,
    },
  ];

  return (
    <Card className="animate-fade-in-up stagger-2">
      <CardContent className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-[var(--color-foreground)]">What happens next</h2>
        <ol className="mt-4">
          {steps.map((step, index) => {
            const isLast = index === steps.length - 1;
            const isActive = step.state === "active";
            return (
              <li key={step.title} className="relative flex gap-3 pb-5 last:pb-0">
                {!isLast ? (
                  <span
                    aria-hidden
                    className="absolute left-[13px] top-7 bottom-1 w-px bg-[var(--color-border)]"
                  />
                ) : null}
                <span
                  className={cn(
                    "relative z-[1] flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums",
                    isActive
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white shadow-sm"
                      : "border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-muted-foreground)]",
                  )}
                >
                  {index + 1}
                </span>
                <div className="min-w-0 pt-0.5">
                  <p
                    className={cn(
                      "text-sm font-medium",
                      isActive
                        ? "text-[var(--color-foreground)]"
                        : "text-[var(--color-muted-foreground)]",
                    )}
                  >
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-muted-foreground)]">
                    {step.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

function ManagerFirstRun({
  officeName,
  inviteCode,
  canRefresh,
  onRefresh,
}: {
  officeName: string;
  inviteCode: string;
  canRefresh: boolean;
  onRefresh: () => Promise<string | null>;
}) {
  const { code, hasCode, copied, copyCode, refreshing, refreshCode } = useInviteCode(
    inviteCode,
    canRefresh,
    onRefresh,
  );

  const nextSteps = [
    {
      href: "/settings",
      icon: Clock,
      title: "Set your office hours",
      detail: "Start time, late threshold, and weekend days.",
    },
    {
      href: "/announcements",
      icon: Megaphone,
      title: "Post an announcement",
      detail: "Welcome the team or share a first notice.",
    },
    {
      href: "/taskboard",
      icon: ClipboardCheck,
      title: "Create a task",
      detail: "Assign work and track it through to done.",
    },
  ];

  return (
    <div className="grid gap-5">
      <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* Invite hero — the one action that unlocks everything else */}
        <Card className="animate-fade-in-up stagger-1 border-[var(--color-primary-border)]">
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-office-purple)] text-white shadow-sm">
                <KeyRound className="h-4 w-4" aria-hidden />
              </span>
              <h2 className="text-lg font-semibold text-[var(--color-foreground)]">
                Invite your team
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted-foreground)]">
              Employees enter this code when they register to join {officeName}. You approve each
              request from your inbox.
            </p>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-stretch">
              <div className="flex flex-1 flex-col justify-center rounded-xl border border-dashed border-[var(--color-primary)]/45 bg-[var(--color-primary-muted)]/50 px-5 py-4 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                  Invite code
                </p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] tabular-nums text-[var(--color-primary-text)]">
                  {code}
                </p>
              </div>
              <div className="flex gap-2 sm:w-40 sm:flex-col">
                <Button className="flex-1" disabled={!hasCode} onClick={copyCode}>
                  {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy code"}
                </Button>
                {canRefresh ? (
                  <Button
                    variant="outline"
                    className="flex-1 border-[var(--color-primary-border)]"
                    disabled={refreshing}
                    onClick={refreshCode}
                  >
                    <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
                    New code
                  </Button>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>

        <FirstRunTimeline />
      </div>

      <SectionCard
        title="Set up while you wait"
        description="Optional, but your team lands somewhere more useful if you do."
        className="animate-fade-in-up stagger-3"
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {nextSteps.map((step) => {
            const Icon = step.icon;
            return (
              <Link
                key={step.href}
                href={step.href}
                className="card-interactive group flex items-start gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-background)]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-muted)] text-[var(--color-muted-foreground)] transition-colors group-hover:bg-[var(--color-primary-muted)] group-hover:text-[var(--color-primary-text)]">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--color-foreground)]">{step.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-muted-foreground)]">
                    {step.detail}
                  </p>
                </div>
                <ArrowRight
                  className="ml-auto mt-1 h-4 w-4 shrink-0 text-[var(--color-muted-foreground)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--color-primary-text)]"
                  aria-hidden
                />
              </Link>
            );
          })}
        </div>
      </SectionCard>
    </div>
  );
}

/* ── Main DashboardHome ──────────────────────────────────── */

export default function DashboardHome() {
  const { data: session, status: sessionStatus } = useSession();
  const snapshot = {
    attendance: useWorkspaceSlice("attendance"),
    complaints: useWorkspaceSlice("complaints"),
    joinedUserIds: useWorkspaceSlice("joinedUserIds"),
    meetings: useWorkspaceSlice("meetings"),
    notices: useWorkspaceSlice("notices"),
    office: useWorkspaceSlice("office"),
    settings: useWorkspaceSlice("settings"),
    tasks: useWorkspaceSlice("tasks"),
  };
  const setSnapshot = updateWorkspaceSnapshot;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [empCheckInBusy, setEmpCheckInBusy] = useState(false);
  const [empCheckInError, setEmpCheckInError] = useState("");
  const [empCheckInReason, setEmpCheckInReason] = useState("");
  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isEmployee = role === "employee";
  const isOrganizationOwner = Boolean(session?.user?.isSupermanager);
  const [officialDayMetrics, setOfficialDayMetrics] = useState<DashboardDayMetrics | null>(null);
  const [workspaceHydrationTimedOut, setWorkspaceHydrationTimedOut] = useState(false);
  const [showInitialSplash, setShowInitialSplash] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      window.sessionStorage.getItem(DASHBOARD_SPLASH_PENDING_KEY) === "1" ||
      params.get("login") === "1"
    ) {
      setShowInitialSplash(true);
    }
  }, []);

  const currentUserName = session?.user?.name ?? "there";
  const currentUserId = session?.user?.appUserId ?? session?.user?.id ?? "guest";
  const currentUserNormalizedName = currentUserName.trim().toLowerCase();

  // AppShell intentionally loads only shell-owned workspace identity/notices. The
  // dashboard is the one page that renders all four operational collections, so it
  // owns this parallel bootstrap and keeps the same realtime-populated store slices.
  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    let cancelled = false;

    void (async () => {
      try {
        const responses = await Promise.all([
          fetch("/api/attendance", { cache: "no-store" }),
          fetch("/api/meetings", { cache: "no-store" }),
          fetch("/api/tasks", { cache: "no-store" }),
          fetch("/api/complaints", { cache: "no-store" }),
        ]);
        const [attendanceData, meetingsData, tasksData, complaintsData] = await Promise.all(
          responses.map((response) =>
            response.ok ? response.json().catch(() => null) : Promise.resolve(null),
          ),
        );
        if (cancelled) return;
        setSnapshot((current) => ({
          ...current,
          attendance: Array.isArray(attendanceData?.attendance)
            ? attendanceData.attendance
            : current.attendance,
          meetings: Array.isArray(meetingsData?.meetings)
            ? meetingsData.meetings
            : current.meetings,
          tasks: Array.isArray(tasksData?.tasks) ? tasksData.tasks : current.tasks,
          complaints: Array.isArray(complaintsData?.complaints)
            ? complaintsData.complaints
            : current.complaints,
        }));
      } catch {
        // Individual page widgets already render their empty/error-safe states; realtime
        // remains connected and can populate a slice after a transient bootstrap failure.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionStatus, setSnapshot]);

  // Re-derived on an interval and on focus so a dashboard left open past
  // office-midnight doesn't keep serving yesterday's date/greeting.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const interval = window.setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
    };
  }, []);

  const officeTz = snapshot.office.timezone || "Asia/Dhaka";
  const today = formatDateKeyInTimeZone(now, officeTz);
  const todayLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: officeTz,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  const {
    meetingsToday,
    openIssues,
    activeTasks,
    presentTodayCount,
    onSiteTodayCount,
    lateTodayCount,
    remoteTodayCount,
    leaveTodayCount,
    absentTodayCount,
    checkInCoverage,
    workedRate,
    urgentTaskCount,
    blockedTaskCount,
  } = (() => {
    const attendanceToday = snapshot.attendance.filter((e) => e.date === today);
    const meetingsToday = snapshot.meetings.filter((e) => e.date === today);
    const openIssues = snapshot.complaints.filter((e) => e.status !== "resolved");
    const activeTasks = snapshot.tasks.filter((e) => e.status !== "done");
    const fallbackPresentCount = attendanceToday.filter((e) => e.status === "present").length;
    const fallbackLateCount = attendanceToday.filter((e) => e.status === "late").length;
    const fallbackRemoteCount = attendanceToday.filter((e) => e.status === "remote").length;
    const fallbackLeaveCount = attendanceToday.filter((e) => e.status === "on_leave").length;
    const fallbackAbsentCount = attendanceToday.filter((e) => e.status === "absent").length;
    const fallbackTeamSize = Math.max(snapshot.joinedUserIds.length, attendanceToday.length);
    const fallbackWorkedUnits = fallbackPresentCount + fallbackLateCount + fallbackRemoteCount;
    const dayMetrics = officialDayMetrics ?? {
      expectedUnits: fallbackTeamSize,
      present: fallbackPresentCount,
      late: fallbackLateCount,
      remote: fallbackRemoteCount,
      onSite: fallbackPresentCount,
      onLeave: fallbackLeaveCount,
      absent: fallbackAbsentCount,
      workedUnits: fallbackWorkedUnits,
      checkInCount: fallbackPresentCount + fallbackLateCount + fallbackRemoteCount,
    };
    const teamSize = dayMetrics.expectedUnits;
    const checkInCoverage = teamSize > 0 ? (dayMetrics.checkInCount / teamSize) * 100 : 0;
    const workedRate = teamSize > 0 ? (dayMetrics.workedUnits / teamSize) * 100 : 0;
    const urgentTaskCount = activeTasks.filter((e) => e.priority === "urgent").length;
    const blockedTaskCount = activeTasks.filter((e) => e.status === "blocked").length;

    return {
      meetingsToday,
      openIssues,
      activeTasks,
      presentTodayCount: dayMetrics.present,
      onSiteTodayCount: dayMetrics.onSite,
      lateTodayCount: dayMetrics.late,
      remoteTodayCount: dayMetrics.remote,
      leaveTodayCount: dayMetrics.onLeave,
      absentTodayCount: dayMetrics.absent,
      checkInCoverage,
      workedRate,
      urgentTaskCount,
      blockedTaskCount,
    };
  })();

  const { myAttendanceToday, myAttendanceRows } = (() => {
    const myAttendance = snapshot.attendance.filter((e) => e.userId === currentUserId);
    return {
      myAttendanceToday: myAttendance.find((e) => e.date === today),
      myAttendanceRows: myAttendance.map((r) => ({ date: r.date, status: r.status })),
    };
  })();

  const greetingHour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: officeTz,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const greeting =
    greetingHour < 12 ? "Good morning" : greetingHour < 17 ? "Good afternoon" : "Good evening";

  const attendanceTrend = (() => {
    const countsByDate = new Map<string, number>();
    for (const record of snapshot.attendance) {
      countsByDate.set(record.date, (countsByDate.get(record.date) ?? 0) + 1);
    }
    return Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now.getTime() - (6 - i) * 86400000);
      const key = formatDateKeyInTimeZone(date, officeTz);
      return {
        day: date.toLocaleDateString("en-US", { timeZone: officeTz, weekday: "short" }),
        attendance: countsByDate.get(key) ?? 0,
      };
    });
  })();

  // Fills mirror the app's status semantics so a color means the same thing
  // here as on the status badges: present=success, remote=info, late=caution,
  // leave=neutral, absent=danger.
  const operationsMix = [
    { name: "Present", value: onSiteTodayCount, fill: "var(--color-success)" },
    { name: "Remote", value: remoteTodayCount, fill: "var(--color-info)" },
    { name: "Late", value: lateTodayCount, fill: "var(--color-caution)" },
    { name: "Leave", value: leaveTodayCount, fill: "var(--color-muted-foreground)" },
    { name: "Absent", value: absentTodayCount, fill: "var(--color-danger)" },
  ].filter((e) => e.value > 0);

  useEffect(() => {
    if (isEmployee || !role) return;
    let cancelled = false;
    async function loadOfficialDayMetrics() {
      try {
        const response = await fetch(`/api/eod-summary?date=${today}`, { cache: "no-store" });
        if (!response.ok) {
          if (!cancelled) setOfficialDayMetrics(null);
          return;
        }
        const data = await response.json();
        const metrics = metricsFromEodPayload(data);
        if (!cancelled) setOfficialDayMetrics(metrics);
      } catch {
        if (!cancelled) setOfficialDayMetrics(null);
      }
    }
    void loadOfficialDayMetrics();
    return () => {
      cancelled = true;
    };
  }, [isEmployee, role, today]);

  useEffect(() => {
    if (
      snapshot.office.onboardingComplete ||
      snapshot.office.name ||
      snapshot.office.inviteCode !== "______"
    ) {
      setWorkspaceHydrationTimedOut(false);
      return;
    }
    const timeout = window.setTimeout(() => setWorkspaceHydrationTimedOut(true), 2500);
    return () => window.clearTimeout(timeout);
  }, [snapshot.office.inviteCode, snapshot.office.name, snapshot.office.onboardingComplete]);

  const hasWorkspaceIdentity =
    snapshot.office.onboardingComplete ||
    Boolean(snapshot.office.name) ||
    snapshot.office.inviteCode !== "______";

  useEffect(() => {
    if (!role || (!hasWorkspaceIdentity && !workspaceHydrationTimedOut)) return;
    window.sessionStorage.removeItem(DASHBOARD_SPLASH_PENDING_KEY);
    setShowInitialSplash(false);
  }, [hasWorkspaceIdentity, role, workspaceHydrationTimedOut]);

  useEffect(() => {
    if (searchParams.get("login") !== "1") return;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("login");
    const query = nextParams.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const handleInlineCheckIn = useCallback(
    async (status: AttendanceStatus, note?: string) => {
      const existing = snapshot.attendance.find(
        (r) => r.date === today && r.userId === currentUserId,
      );
      // A rejected remote day is re-checkable on site — the server converts the row.
      // Blocking here would keep the day locked as absent regardless.
      const rejectedRemote = existing?.remoteApprovalStatus === "rejected";
      if (existing && !(rejectedRemote && status !== "remote"))
        throw new Error("Already checked in today.");
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkInType: status === "remote" ? "remote" : "office",
          note,
          lateReason: note,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to check in.");
      setSnapshot((current) => ({
        ...current,
        attendance: [
          data.attendance,
          ...current.attendance.filter(
            (record) =>
              record.id !== data.attendance.id &&
              !(record.userId === data.attendance.userId && record.date === data.attendance.date),
          ),
        ],
      }));
    },
    [currentUserId, snapshot.attendance, today, setSnapshot],
  );

  const handleRefreshInviteCode = useCallback(async () => {
    const response = await fetch("/api/workspaces/current/refresh-invite-code", { method: "POST" });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.inviteCode) return null;
    setSnapshot((current) => ({
      ...current,
      office: { ...current.office, inviteCode: data.inviteCode },
    }));
    return data.inviteCode as string;
  }, [setSnapshot]);

  if (sessionStatus === "loading" || !role) {
    return <PageLoadingSkeleton rows={5} variant={showInitialSplash ? "splash" : "default"} />;
  }

  /* ── Employee view ───────────────────────────────────────── */

  if (isEmployee) {
    const myPendingTasks = snapshot.tasks.filter(
      (t) =>
        t.status !== "done" && t.assignedToName.trim().toLowerCase() === currentUserNormalizedName,
    ).length;
    const presentDays = myAttendanceRows.filter((r) => r.status === "present").length;
    const lateDays = myAttendanceRows.filter((r) => r.status === "late").length;
    const checkedIn = Boolean(myAttendanceToday);
    const isNewEmployee = myAttendanceRows.length === 0;
    const personalAttendanceTrend = buildPersonalAttendanceTrend(myAttendanceRows, officeTz, now);

    const doCheckIn = async (status: AttendanceStatus) => {
      if (
        status === "remote" &&
        snapshot.settings.requireRemoteReason &&
        !empCheckInReason.trim()
      ) {
        setEmpCheckInError("Please add a brief reason for remote work.");
        return;
      }
      setEmpCheckInBusy(true);
      setEmpCheckInError("");
      try {
        await handleInlineCheckIn(status, empCheckInReason.trim() || undefined);
        setEmpCheckInReason("");
      } catch (e) {
        setEmpCheckInError(e instanceof Error ? e.message : "Check-in failed. Try again.");
      } finally {
        setEmpCheckInBusy(false);
      }
    };

    return (
      <PageContainer>
        <PageHeader
          title={`${greeting}, ${currentUserName.split(" ")[0]}`}
          description={
            checkedIn
              ? `Checked in as ${(STATUS_LABEL[myAttendanceToday!.status] ?? "present").toLowerCase()}${
                  myAttendanceToday?.checkIn
                    ? ` at ${formatOfficeTime(myAttendanceToday.checkIn, officeTz)}`
                    : ""
                }.`
              : isNewEmployee
                ? `Welcome to ${snapshot.office.name || "the team"}. Check in to log your first day.`
                : `Today is ${todayLabel}. Check in to start your workday.`
          }
          actions={
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold",
                checkedIn
                  ? "border-[var(--color-success-border)] bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                  : "border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  checkedIn ? "bg-[var(--color-success)]" : "bg-[var(--color-warning)]",
                )}
              />
              {checkedIn
                ? (STATUS_LABEL[myAttendanceToday!.status] ?? "Checked in")
                : "Not checked in"}
            </span>
          }
        />

        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          {/* Check-in card */}
          <Card
            className={cn(
              !checkedIn &&
                "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
            )}
          >
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--color-foreground)]">
                  {checkedIn ? "Your workday is underway" : "Start your workday"}
                </p>
                <p className="text-sm text-[var(--color-muted-foreground)]">
                  {checkedIn
                    ? "You're logged for today. View attendance history or check team announcements."
                    : "Choose office or remote check-in to record attendance for today."}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {checkedIn ? (
                  <>
                    <Button asChild size="sm">
                      <Link href="/attendance">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        View attendance
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href="/announcements">Announcements</Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      disabled={empCheckInBusy}
                      onClick={() => doCheckIn("present")}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {empCheckInBusy ? "Checking in..." : "Check in"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={empCheckInBusy}
                      onClick={() => doCheckIn("remote")}
                    >
                      Remote work
                    </Button>
                  </>
                )}
              </div>

              {!checkedIn &&
              (snapshot.settings.requireRemoteReason || snapshot.settings.requireLateReason) ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--color-muted-foreground)]">
                    Check-in reason
                  </p>
                  <Textarea
                    value={empCheckInReason}
                    onChange={(event) => setEmpCheckInReason(event.target.value)}
                    placeholder="Add a remote-work reason or late-arrival explanation."
                    className="min-h-[3.5rem]"
                  />
                </div>
              ) : null}

              {empCheckInError ? (
                <p
                  className="rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-xs text-[var(--color-danger-text)]"
                  role="alert"
                >
                  {empCheckInError}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Quick stats */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <StatCard
              label="Present days"
              value={`${presentDays}/${myAttendanceRows.length}`}
              icon={ClipboardCheck}
              tone="brand"
              featured
            />
            <StatCard
              label="Late arrivals"
              value={String(lateDays).padStart(2, "0")}
              icon={AlertTriangle}
              tone="amber"
              featured={lateDays > 0}
            />
            <StatCard
              label="Open tasks"
              value={String(myPendingTasks)}
              icon={MessageSquareShare}
              tone="sky"
              featured={myPendingTasks > 0}
            />
          </div>
        </div>

        <EmployeePersonalAnalytics attendanceTrend={personalAttendanceTrend} />

        <SectionCard
          title="Today's meetings"
          description="Meetings scheduled for your workspace today."
          action={
            <Button variant="outline" size="sm" asChild>
              <Link href="/calendar">View calendar</Link>
            </Button>
          }
        >
          {meetingsToday.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/20 py-10 text-center">
              <p className="text-sm text-[var(--color-muted-foreground)]">
                No meetings scheduled for today.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {meetingsToday.slice(0, 5).map((meeting) => (
                <li
                  key={meeting.id}
                  className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3 transition-colors hover:bg-[var(--color-info-surface)] hover:border-[var(--color-info-border)] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-[var(--color-foreground)]">
                      {meeting.title}
                    </p>
                    <p className="text-xs text-[var(--color-muted-foreground)]">
                      by {meeting.organizerName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
                    <CalendarClock className="h-3.5 w-3.5" />
                    {meeting.startTime} – {meeting.endTime}
                    <span className="rounded border border-[var(--color-border)] px-2 py-0.5 font-medium">
                      {now.toLocaleDateString("en-US", {
                        timeZone: officeTz,
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </PageContainer>
    );
  }

  /* ── Manager / default view ──────────────────────────────── */

  if (!hasWorkspaceIdentity && !workspaceHydrationTimedOut) {
    return <PageLoadingSkeleton rows={5} variant={showInitialSplash ? "splash" : "default"} />;
  }

  // Onboarding is "done" once the workspace is actually in use; until then it
  // is a genuine first run, so we swap the wall of zeros for the activation
  // panel. See isWorkspaceInUse for why this is the authoritative signal.
  if (hasWorkspaceIdentity && !isWorkspaceInUse(snapshot)) {
    return (
      <PageContainer>
        <PageHeader
          eyebrow={todayLabel}
          title={`Welcome to ${snapshot.office.name || "your workspace"}`}
          description="Your workspace is ready. Invite your team to start tracking attendance, tasks, and meetings."
        />
        <ManagerFirstRun
          officeName={snapshot.office.name || "your office"}
          inviteCode={snapshot.office.inviteCode}
          canRefresh={isOrganizationOwner}
          onRefresh={handleRefreshInviteCode}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow={todayLabel}
        title={`${snapshot.office.name || "Workspace"} operations`}
        description="Today's attendance and the workload that needs a manager."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/eod-summary">
              Daily brief
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-3">
        <div className="flex flex-col gap-5 xl:col-span-2">
          <ManagerOperationsPulse
            workedRate={workedRate}
            checkInCoverage={checkInCoverage}
            lateToday={lateTodayCount}
            remoteToday={remoteTodayCount}
            leaveToday={leaveTodayCount}
            absentToday={absentTodayCount}
            pendingTasks={activeTasks.length}
            openIssues={openIssues.length}
          />

          <ManagerInboxCard />

          <CommandCenterAnalytics attendanceTrend={attendanceTrend} operationsMix={operationsMix} />
        </div>

        <div className="flex flex-col gap-5">
          <ManagerInviteCodeCard
            inviteCode={snapshot.office.inviteCode}
            canRefresh={isOrganizationOwner}
            onRefresh={handleRefreshInviteCode}
          />

          {isOrganizationOwner ? (
            <OwnerAttendanceNotice />
          ) : (
            <AttendancePulse
              myAttendanceToday={myAttendanceToday}
              requireRemoteReason={snapshot.settings.requireRemoteReason}
              requireLateReason={snapshot.settings.requireLateReason}
              timeZone={officeTz}
              role={role}
              onCheckedIn={handleInlineCheckIn}
            />
          )}

          <ManagerDailySummary
            reportDate={today}
            officeName={snapshot.office.name}
            presentToday={presentTodayCount}
            lateToday={lateTodayCount}
            remoteToday={remoteTodayCount}
            absentToday={absentTodayCount}
            pendingTasks={activeTasks.length}
            urgentTasks={urgentTaskCount}
            blockedTasks={blockedTaskCount}
            meetingsToday={meetingsToday.length}
            openIssues={openIssues.length}
          />
        </div>
      </div>
    </PageContainer>
  );
}
