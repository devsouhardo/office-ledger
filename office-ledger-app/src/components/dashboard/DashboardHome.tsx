"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Megaphone,
  MessageSquareShare,
  MessageSquareWarning,
  Monitor,
  MoreHorizontal,
  ShieldAlert,
  User,
  Users,
  Zap,
} from "lucide-react";
import { getUnseenNoticeIds } from "@/lib/notice-read-state";
import {
  getCurrentMinutesInTimezone,
  isPastLateThreshold,
  shouldRequireAttendanceReason,
} from "@/lib/workspace-policy";
import {
  useWorkspaceStore,
  type AttendanceStatus,
  type ComplaintCategory,
  type WorkspaceSnapshot,
} from "@/lib/workspace-store";

/* ── Lazy-loaded analytics (manager only) ── */
const CommandCenterAnalytics = dynamic(
  () => import("@/components/dashboard/CommandCenterAnalytics"),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-6">
        <div className="surface-card h-[380px] animate-pulse" />
        <div className="surface-card h-[360px] animate-pulse" />
      </div>
    ),
  },
);

const EmployeePersonalAnalytics = dynamic(
  () => import("@/components/dashboard/EmployeePersonalAnalytics"),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="surface-card h-[340px] animate-pulse" />
        <div className="surface-card h-[340px] animate-pulse" />
        <div className="surface-card h-[340px] animate-pulse xl:col-span-2" />
      </div>
    ),
  },
);

/* ── Constants ──────────────────────────────────────────── */

const STATUS_DOT_CLASS: Record<string, string> = {
  present: "streak-dot-present",
  remote: "streak-dot-remote",
  late: "streak-dot-late",
  on_leave: "streak-dot-late",
  absent: "streak-dot-absent",
};

const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  remote: "Remote",
  late: "Late",
  on_leave: "On Leave",
  absent: "Absent",
};

const CHECKIN_OPTIONS: { status: AttendanceStatus; label: string; emoji: string }[] = [
  { status: "present", label: "Present", emoji: "✅" },
  { status: "remote", label: "Remote", emoji: "🏠" },
  { status: "late", label: "Late", emoji: "⚠️" },
  { status: "on_leave", label: "On Leave", emoji: "🏖️" },
];

const REPORT_CHIPS: {
  id: string;
  label: string;
  emoji: string;
  icon: typeof Monitor;
  category: ComplaintCategory;
}[] = [
  { id: "it", label: "IT Issue", emoji: "🖥️", icon: Monitor, category: "technical_issue" },
  { id: "hr", label: "HR Matter", emoji: "👤", icon: User, category: "hr_issue" },
  { id: "admin", label: "Admin Request", emoji: "📋", icon: AlertTriangle, category: "office_issue" },
  { id: "other", label: "Others", emoji: "🧩", icon: MoreHorizontal, category: "management_issue" },
];

const MS_PER_DAY = 86400000;
const STREAK_QUALIFYING = new Set(["present", "remote", "late"]);

function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getWeekdayInTimeZone(date: Date, timeZone: string): number {
  const label = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(date);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[label] ?? 0;
}

function computeWeekAttendanceDots(
  myRecords: Array<{ date: string; status: string }>,
  timeZone: string,
  weekendDays: number[],
): Array<{ date: string; dayLabel: string; status: string | null; isToday: boolean }> {
  const now = new Date();
  const todayKey = formatDateKeyInTimeZone(now, timeZone);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * MS_PER_DAY);
    const dateKey = formatDateKeyInTimeZone(d, timeZone);
    const weekday = getWeekdayInTimeZone(d, timeZone);
    const isWeekend = weekendDays.includes(weekday);
    const record = myRecords.find((r) => r.date === dateKey);
    return {
      date: dateKey,
      dayLabel: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(d),
      status: isWeekend ? null : record?.status ?? "absent",
      isToday: dateKey === todayKey,
    };
  });
}

/** Consecutive qualifying workdays (skips configured weekend days; uses office timezone calendar). */
function computeAttendanceStreak(
  myRecords: Array<{ date: string; status: string }>,
  timeZone: string,
  weekendDays: number[],
): number {
  let streak = 0;
  let cursor = new Date();
  for (let _step = 0; _step < 370; _step++) {
    const key = formatDateKeyInTimeZone(cursor, timeZone);
    const dow = getWeekdayInTimeZone(cursor, timeZone);
    if (weekendDays.includes(dow)) {
      cursor = new Date(cursor.getTime() - MS_PER_DAY);
      continue;
    }
    const rec = myRecords.find((r) => r.date === key);
    if (rec && STREAK_QUALIFYING.has(rec.status)) {
      streak++;
      cursor = new Date(cursor.getTime() - MS_PER_DAY);
    } else {
      break;
    }
  }
  return streak;
}

/* ── AttendancePulse widget ─────────────────────────────── */

function AttendancePulse({
  myAttendanceToday,
  myAttendanceRows,
  weekendDays,
  presentCheckInLocked,
  lateThresholdMinutes,
  requireManagerApproval,
  role,
  timezone,
  onCheckedIn,
}: {
  myAttendanceToday: { status: string; checkIn?: string } | undefined;
  myAttendanceRows: Array<{ date: string; status: string }>;
  weekendDays: number[];
  presentCheckInLocked: boolean;
  lateThresholdMinutes: number;
  requireManagerApproval: boolean;
  role?: string | null;
  timezone: string;
  onCheckedIn: (status: AttendanceStatus, note?: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const showStreak = role === "employee";

  const dots = computeWeekAttendanceDots(myAttendanceRows, timezone, weekendDays);
  const streak = computeAttendanceStreak(myAttendanceRows, timezone, weekendDays);
  const checkedIn = Boolean(myAttendanceToday);
  const needsReason =
    selectedStatus !== null && shouldRequireAttendanceReason(role, selectedStatus, requireManagerApproval);

  const handleSubmit = async () => {
    if (!selectedStatus) { setError("Choose a status first."); return; }
    if (selectedStatus === "present" && presentCheckInLocked) {
      setError(`Present check-in is unavailable after the ${lateThresholdMinutes}-minute late threshold.`);
      return;
    }
    if (needsReason && !reason.trim()) { setError("Please add a brief reason."); return; }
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
    <div className="flex flex-col gap-4 overflow-hidden rounded-[30px] border border-[#ddddee] bg-[linear-gradient(135deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.96)_55%,rgba(232,252,253,0.94)_100%)] p-4 shadow-[0_24px_60px_-34px_rgba(65,54,99,0.32)] sm:p-5">
      <div className="min-w-0 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 pr-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#564884]">Attendance</p>
            <h2 className="font-display mt-0.5 text-xl tracking-[-0.04em] text-slate-900 sm:text-2xl">
              {checkedIn ? "You're checked in" : "Check in for today"}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] ${
                checkedIn ? "bg-[#e8fcfd] text-[#0f848a]" : "bg-[#fff7e5] text-[#996600]"
              }`}>
                {checkedIn ? "Logged" : "Pending"}
              </span>
              <span className="inline-flex items-center rounded-full bg-white/70 px-3 py-1 text-[11px] font-semibold text-slate-600">
                {role === "employee"
                  ? presentCheckInLocked
                    ? "Late threshold passed"
                    : "On time window"
                  : "Flexible check-in"}
              </span>
            </div>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#6c5ba4_0%,#2aaad5_55%,#0f848a_100%)] text-white shadow-[0_10px_24px_-10px_rgba(108,91,164,0.52)]">
            <ClipboardCheck className="h-5 w-5" />
          </span>
        </div>

        {!checkedIn ? (
          <div className="space-y-2">
            {!expanded ? (
              <button
                type="button"
                id="checkin-cta"
                className="cta-emerald w-full py-3.5"
                onClick={() => setExpanded(true)}
              >
                <Zap className="h-4 w-4" />
                Open check-in
              </button>
            ) : (
              <div className="animate-scale-in space-y-3 rounded-[24px] border border-white/70 bg-white/70 p-3 sm:p-4">
                {presentCheckInLocked && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-700">
                    The late threshold has passed. Choose <span className="font-bold">Late</span> instead of <span className="font-bold">Present</span>.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CHECKIN_OPTIONS.map((opt) => (
                    <button
                      key={opt.status}
                      type="button"
                      onClick={() => { setSelectedStatus(opt.status); setError(""); }}
                      disabled={presentCheckInLocked && opt.status === "present"}
                      className={`flex min-h-[84px] flex-col items-start justify-between rounded-2xl border px-3 py-3 text-left text-xs font-semibold transition-all sm:text-sm ${
                        selectedStatus === opt.status
                          ? "border-[#6c5ba4] bg-[linear-gradient(135deg,rgba(240,239,246,0.98)_0%,rgba(232,252,253,0.92)_100%)] text-[#413663] shadow-[0_0_0_3px_rgba(108,91,164,0.12)]"
                          : "border-slate-200 bg-white/85 text-slate-700 hover:border-[#a79cc9] hover:bg-[#f0eff6]/70"
                      } ${presentCheckInLocked && opt.status === "present" ? "cursor-not-allowed opacity-45" : ""}`}
                    >
                      <span className="text-lg leading-none">{opt.emoji}</span>
                      {opt.label}
                    </button>
                  ))}
                </div>

                {needsReason && (
                  <div className="input-shell animate-slide-down">
                    <label className="input-label">Reason</label>
                    <textarea
                      className="input-control min-h-[4.5rem] resize-none"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={selectedStatus === "late" ? "Why are you late today?" : "Why are you working remotely?"}
                    />
                  </div>
                )}

                {error && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-semibold text-rose-700">
                    {error}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setExpanded(false); setSelectedStatus(null); setError(""); }}
                    className="cta-secondary flex-1 py-2 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={busy || !selectedStatus}
                    className="cta-emerald flex-[2] py-2 text-sm"
                  >
                    {busy ? "Submitting…" : "Submit"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="animate-fade-in-up flex items-center gap-3 rounded-[22px] border border-[#75eaf0]/35 bg-[linear-gradient(135deg,rgba(232,252,253,0.98)_0%,rgba(234,247,251,0.94)_100%)] px-4 py-3 text-left text-sm shadow-[0_16px_30px_-22px_rgba(10,88,92,0.35)]">
            <CheckCircle2 className="h-5 w-5 shrink-0 self-center" />
            <span className="min-w-0 flex-1 leading-snug">
              {STATUS_LABEL[myAttendanceToday!.status] ?? "Checked in"}
              {myAttendanceToday?.checkIn
                ? ` · ${new Date(myAttendanceToday.checkIn).toLocaleTimeString("en-BD", { hour: "2-digit", minute: "2-digit" })}`
                : ""}
            </span>
          </div>
        )}

        <Link href="/attendance" className="inline-flex items-center gap-1 text-xs font-semibold text-[#413663] hover:text-[#161221]">
          Full history
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {showStreak ? (
        <div className="rounded-[24px] border border-[#c4bddb] bg-[linear-gradient(135deg,rgba(255,255,255,0.78)_0%,rgba(240,239,246,0.88)_100%)] px-4 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Workday streak</p>
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#ffdd99] bg-[#fff7e5] px-3 py-1.5">
              <Flame className={`h-4 w-4 ${streak > 0 ? "text-[#cc8800]" : "text-slate-300"}`} />
              <span className={`font-display text-xl tabular-nums tracking-[-0.04em] ${streak > 0 ? "text-[#996600]" : "text-slate-400"}`}>
                {streak}
              </span>
            </div>
          </div>

          <div className="mt-4 grid w-full grid-cols-7 gap-2">
            {dots.map((dot, i) => {
              const dotClass = dot.status ? STATUS_DOT_CLASS[dot.status] : "";
              const dotStatusLabel = dot.status ? STATUS_LABEL[dot.status] : "Weekend";
              return (
                <div key={dot.date} className="group/dot flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-white/80 bg-white/82 px-1.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
                  <div
                    style={{ animationDelay: `${i * 40}ms` }}
                    className={`relative streak-dot ${dotClass} ${dot.isToday ? "streak-dot-today" : ""} ${dot.status ? "animate-streak-pop" : ""}`}
                  >
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-full border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold whitespace-nowrap text-slate-700 opacity-0 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.45)] transition group-hover/dot:opacity-100">
                      {dotStatusLabel}
                    </span>
                  </div>
                  <span
                    className={`w-full truncate text-center text-[9px] font-bold uppercase leading-none tracking-tight ${dot.isToday ? "text-[#564884]" : "text-slate-400"}`}
                  >
                    {dot.dayLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ── Today at a Glance widget ───────────────────────────── */

function TodayGlance({
  notices,
  unseenIds,
}: {
  notices: Array<{ id: string; title: string; content: string; createdAt: string }>;
  unseenIds: string[];
}) {
  const noticePreview = notices.slice(0, 2);

  return (
    <div className="flex flex-col gap-4 rounded-[30px] border border-[#ddddee] bg-[linear-gradient(135deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.96)_56%,rgba(232,252,253,0.94)_100%)] p-5 shadow-[0_24px_60px_-34px_rgba(65,54,99,0.28)] sm:p-6">
      <div>
        <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Notices</h2>
      </div>

      <div className="flex flex-col gap-3">
        <div className="rounded-[24px] border border-[#c4bddb] bg-[linear-gradient(180deg,rgba(238,238,247,0.94)_0%,rgba(240,239,246,0.9)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#6c5ba4_0%,#5356ac_100%)] text-white shadow-[0_12px_22px_-18px_rgba(65,54,99,0.55)]">
                <Megaphone className="h-4 w-4" />
              </span>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#413663]">Notices</p>
            </div>
            {unseenIds.length > 0 ? (
              <span className="rounded-full bg-[#fa003f] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                {unseenIds.length} new
              </span>
            ) : null}
          </div>
          {noticePreview.length === 0 ? (
            <p className="text-sm text-slate-600">No notices</p>
          ) : (
            <ul className="space-y-2">
              {noticePreview.map((notice) => (
                <li key={notice.id} className="rounded-2xl border border-white/80 bg-white/78 px-3 py-2.5 shadow-[0_14px_28px_-24px_rgba(17,34,69,0.24)]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{notice.title}</p>
                    {unseenIds.includes(notice.id) ? (
                      <span className="shrink-0 text-[9px] font-bold uppercase text-[#fa003f]">New</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link href="/notices" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#413663] hover:text-[#161221]">
            All notices
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ── Quick Report widget ────────────────────────────────── */

function QuickReport({
  myOpenIssues,
  onSubmit,
}: {
  myOpenIssues: Array<{ id: string; title: string; status: string; type?: string }>;
  onSubmit: (type: string, description: string, isAnonymous: boolean) => Promise<void>;
}) {
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [reportAnonymous, setReportAnonymous] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!activeChip || !description.trim()) { setError("Choose a category and describe the issue."); return; }
    setBusy(true);
    setError("");
    try {
      await onSubmit(activeChip, description.trim(), reportAnonymous);
      setDone(true);
      setTimeout(() => { setDone(false); setActiveChip(null); setDescription(""); setReportAnonymous(true); }, 2500);
    } catch {
      setError("Failed to submit. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-5 rounded-[30px] border border-[#ddddee] bg-[linear-gradient(160deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.95)_48%,rgba(255,247,229,0.92)_100%)] p-5 shadow-[0_24px_60px_-34px_rgba(17,34,69,0.28)] sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Report an issue</h2>
        </div>
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#6c5ba4_0%,#5356ac_100%)] text-white shadow-[0_14px_24px_-18px_rgba(65,54,99,0.52)]">
          <ShieldAlert className="h-5 w-5" />
        </span>
      </div>

      {done ? (
        <div className="animate-scale-in flex flex-col items-center gap-2 rounded-[24px] border border-[#75eaf0]/40 bg-[linear-gradient(135deg,rgba(232,252,253,0.98)_0%,rgba(234,247,251,0.94)_100%)] p-6 text-center shadow-[0_16px_30px_-24px_rgba(10,88,92,0.35)]">
          <CheckCircle2 className="h-8 w-8 text-[#0f848a]" />
          <p className="font-semibold text-[#052c2e]">Report submitted!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Category chips */}
          <div className="flex flex-wrap gap-2">
            {REPORT_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => { setActiveChip(chip.id === activeChip ? null : chip.id); setError(""); }}
                className={`report-chip ${activeChip === chip.id ? "report-chip-active" : ""}`}
              >
                <span>{chip.emoji}</span>
                {chip.label}
              </button>
            ))}
          </div>

          {activeChip && (
            <div className="input-shell animate-slide-down">
              <label className="input-label">Describe the issue</label>
              <textarea
                className="input-control min-h-24 resize-none"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What's going wrong? Give us enough detail to help you quickly."
              />
            </div>
          )}

          {activeChip && (
            <fieldset className="space-y-2 rounded-[24px] border border-white/80 bg-white/72 p-3 shadow-[0_14px_28px_-24px_rgba(17,34,69,0.2)]">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-transparent bg-white/95 px-2.5 py-2 has-[:checked]:border-[#c4bddb]">
                <input
                  type="radio"
                  name="quick-report-visibility"
                  checked={reportAnonymous}
                  onChange={() => setReportAnonymous(true)}
                />
                <span className="text-xs font-medium text-slate-800">Anonymous</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-transparent bg-white/95 px-2.5 py-2 has-[:checked]:border-[#c4bddb]">
                <input
                  type="radio"
                  name="quick-report-visibility"
                  checked={!reportAnonymous}
                  onChange={() => setReportAnonymous(false)}
                />
                <span className="text-xs font-medium text-slate-800">Show my name</span>
              </label>
            </fieldset>
          )}

          {error && (
            <p className="rounded-xl border border-[#fa003f]/20 bg-[#fa003f]/8 p-3 text-xs font-semibold text-[#b0002d]">{error}</p>
          )}

          {activeChip && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={busy}
              className="cta-primary w-full py-2.5 text-sm animate-fade-in-up"
            >
              {busy ? "Submitting…" : "Submit report"}
            </button>
          )}
        </div>
      )}

      {/* Recent open issues */}
      {myOpenIssues.length > 0 && (
        <div className="mt-auto space-y-2 border-t border-white/70 pt-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-400">Open issues</p>
          {myOpenIssues.slice(0, 2).map((issue) => (
            <div key={issue.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/82 px-3 py-2.5 shadow-[0_14px_28px_-24px_rgba(17,34,69,0.2)]">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquareWarning className="h-3.5 w-3.5 shrink-0 text-[#6c5ba4]" />
                <p className="truncate text-sm font-medium text-slate-800">{issue.title}</p>
              </div>
              <span className="shrink-0 rounded-full bg-[#fff7e5] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#996600]">
                Open
              </span>
            </div>
          ))}
          <Link href="/complaints" className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors pt-1">
            View all issues
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}



/* ── Workspace Schedule widget ──────────────────────────── */

function WorkspaceSchedule({
  today,
  meetings,
  breaks,
  setSnapshot,
}: {
  today: string;
  meetings: Array<{ id: string; title: string; startTime: string; endTime: string; organizerName: string }>;
  breaks: Array<{ id: string; name: string; start: string; end: string; category: string }>;
  setSnapshot: (next: WorkspaceSnapshot | ((current: WorkspaceSnapshot) => WorkspaceSnapshot)) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const resp = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, date: today, startTime, endTime, description: "" }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error);
      setSnapshot((current) => ({
        ...current,
        meetings: [...current.meetings, data.meeting],
      }));
      setAdding(false);
      setTitle("");
      setStartTime("");
      setEndTime("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to schedule meeting.");
    } finally {
      setBusy(false);
    }
  };

  const scheduleItems = [
    ...meetings.map(m => ({ id: m.id, title: m.title, start: m.startTime, end: m.endTime, type: "meeting" as const, author: m.organizerName })),
    ...breaks.map(b => ({ id: b.id, title: b.name, start: b.start, end: b.end, type: "break" as const, category: b.category }))
  ].sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div
      className="mt-6 flex w-full flex-col rounded-[32px] border border-[#ddddee] bg-[linear-gradient(145deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.94)_100%)] p-5 shadow-[0_26px_60px_-36px_rgba(17,34,69,0.28)] animate-fade-in-up sm:p-6"
      style={{ animationDelay: "100ms" }}
    >
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Today&apos;s Schedule</h2>
        </div>
        {!adding && (
          <button onClick={() => setAdding(true)} className="cta-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" />
            Add Meeting
          </button>
        )}
      </div>

      {adding && (
        <form
          onSubmit={handleSubmit}
          className="mb-6 animate-fade-in-up rounded-[24px] border border-[#c4bddb] bg-[linear-gradient(135deg,rgba(255,255,255,0.9)_0%,rgba(240,239,246,0.92)_100%)] p-4 shadow-[0_18px_34px_-28px_rgba(65,54,99,0.28)] sm:p-5"
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-800">Schedule new meeting</h3>
            <button type="button" onClick={() => setAdding(false)} className="text-slate-400 hover:text-slate-600">
              <span className="sr-only">Cancel</span>
              &times;
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="input-label">Meeting title</label>
              <input type="text" required value={title} onChange={e => setTitle(e.target.value)} className="input-control" placeholder="Sync up" />
            </div>
            <div>
              <label className="input-label">Start time</label>
              <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} className="input-control" />
            </div>
            <div>
              <label className="input-label">End time</label>
              <input type="time" required value={endTime} onChange={e => setEndTime(e.target.value)} className="input-control" />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={busy} className="cta-primary text-xs px-4 py-2">
              {busy ? "Saving..." : "Confirm Schedule"}
            </button>
          </div>
        </form>
      )}

      {scheduleItems.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-[24px] border border-dashed border-[#c4bddb] bg-white/55 p-8 text-center">
          <p className="text-sm text-slate-500">No schedule items</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {scheduleItems.map((item) => (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-4 rounded-[22px] border px-4 py-3 shadow-[0_14px_28px_-24px_rgba(17,34,69,0.18)] ${
                item.type === "meeting"
                  ? "border-white/85 bg-white/88"
                  : "border-[#c4bddb] bg-[linear-gradient(135deg,rgba(240,239,246,0.92)_0%,rgba(234,247,251,0.85)_100%)]"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`shrink-0 flex h-9 w-9 items-center justify-center rounded-xl ${
                    item.type === "meeting"
                      ? "bg-[linear-gradient(135deg,#2aaad5_0%,#18dce7_100%)] text-white"
                      : "bg-[linear-gradient(135deg,#6c5ba4_0%,#5356ac_100%)] text-white"
                  }`}
                >
                  <CalendarClock className="h-4 w-4" />
                </span>
                <div>
                  <p className="truncate text-sm font-semibold text-slate-900">{item.title}</p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono text-xs font-semibold text-slate-700">{item.start}</p>
                <p className="font-mono text-[10px] text-slate-400">{item.end}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ManagerDailySummary({
  officeName,
  presentRate,
  attendanceToday,
  presentToday,
  lateToday,
  remoteToday,
  absentToday,
  pendingTasks,
  urgentTasks,
  blockedTasks,
  meetingsToday,
  openIssues,
  compact = false,
}: {
  officeName: string;
  presentRate: number;
  attendanceToday: number;
  presentToday: number;
  lateToday: number;
  remoteToday: number;
  absentToday: number;
  pendingTasks: number;
  urgentTasks: number;
  blockedTasks: number;
  meetingsToday: number;
  openIssues: number;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const reportText = `*Daily Summary - ${new Date().toLocaleDateString("en-GB")}*
${officeName ? `Office: ${officeName}` : "Office: Workspace"}
Attendance: ${presentToday} present, ${lateToday} late, ${remoteToday} remote, ${absentToday} absent
Tasks: ${pendingTasks} pending, ${urgentTasks} urgent, ${blockedTasks} blocked
Schedule: ${meetingsToday} meetings today
Issues: ${openIssues} open`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (compact) {
    return (
      <section className="surface-card flex h-full flex-col overflow-hidden p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-700">Daily summary</p>
            <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Manager briefing</h2>
          </div>
          <button onClick={handleCopy} className={copied ? "cta-secondary px-4 py-2 text-sm" : "cta-primary px-4 py-2 text-sm"}>
            <ClipboardCheck className="h-4 w-4" />
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-5 flex flex-1 flex-col rounded-[24px] bg-[linear-gradient(135deg,rgba(17,17,34,0.96)_0%,rgba(50,52,103,0.95)_44%,rgba(10,88,92,0.9)_100%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300/80">Preview</p>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-200">
              Brief
            </span>
          </div>
          <div className="flex-1 rounded-[18px] border border-white/10 bg-white/[0.03] p-3 font-mono text-xs leading-6 whitespace-pre-wrap text-emerald-300">
            {reportText}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="surface-card overflow-hidden p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-700">Daily summary</p>
          <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Manager briefing block</h2>
        </div>
        <button onClick={handleCopy} className={copied ? "cta-secondary" : "cta-primary"}>
          <ClipboardCheck className="h-4 w-4" />
          {copied ? "Copied" : "Copy summary"}
        </button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
        <div className="rounded-[28px] border border-slate-200/80 bg-[linear-gradient(180deg,rgba(248,250,252,0.96)_0%,rgba(255,255,255,0.92)_100%)] p-4 sm:p-5">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600">
            <MessageSquareShare className="h-3.5 w-3.5" />
            Report highlights
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Present rate</p>
              <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{Math.round(presentRate)}%</p>
              <p className="mt-1 text-sm text-slate-500">{presentToday} present from {attendanceToday} records</p>
            </div>
            <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Task load</p>
              <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{pendingTasks}</p>
              <p className="mt-1 text-sm text-slate-500">{urgentTasks} urgent, {blockedTasks} blocked</p>
            </div>
            <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Meetings</p>
              <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{meetingsToday}</p>
              <p className="mt-1 text-sm text-slate-500">scheduled across today’s board</p>
            </div>
            <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Open issues</p>
              <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{openIssues}</p>
              <p className="mt-1 text-sm text-slate-500">items still needing resolution</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3">
            <div className="rounded-[24px] border border-emerald-200/80 bg-emerald-50/80 px-4 py-4">
              <div className="flex items-start gap-3">
                <ClipboardCheck className="mt-0.5 h-4 w-4 text-emerald-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Attendance line</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {presentToday} present, {lateToday} late, {remoteToday} remote, and {absentToday} absent.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[24px] border border-cyan-200/80 bg-cyan-50/80 px-4 py-4">
              <div className="flex items-start gap-3">
                <CalendarClock className="mt-0.5 h-4 w-4 text-cyan-700" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Workload note</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {pendingTasks} tasks remain active, including {urgentTasks} urgent items and {blockedTasks} blocked items.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-[28px] bg-[linear-gradient(135deg,rgba(17,17,34,0.96)_0%,rgba(50,52,103,0.95)_44%,rgba(10,88,92,0.9)_100%)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300/80">Preview</p>
            </div>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-200">
              Daily brief
            </span>
          </div>

          <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4 font-mono text-sm leading-7 whitespace-pre-wrap text-emerald-300">
            {reportText}
          </div>
        </div>
      </div>
    </section>
  );
}

function ManagerOperationsPulse({
  officeName,
  todayLabel,
  presentRate,
  attendanceCoverage,
  lateToday,
  remoteToday,
  leaveToday,
  absentToday,
  pendingTasks,
  openIssues,
}: {
  officeName: string;
  todayLabel: string;
  presentRate: number;
  attendanceCoverage: number;
  lateToday: number;
  remoteToday: number;
  leaveToday: number;
  absentToday: number;
  pendingTasks: number;
  openIssues: number;
}) {
  return (
    <section className="relative overflow-hidden rounded-[34px] border border-slate-200 bg-[linear-gradient(135deg,rgba(12,74,110,0.98)_0%,rgba(8,145,178,0.94)_52%,rgba(16,185,129,0.9)_100%)] p-5 text-white shadow-[0_34px_90px_-36px_rgba(8,47,73,0.72)] sm:p-6">
      <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.2),transparent_58%)]" />
      <div className="relative grid gap-5 xl:grid-cols-[1.3fr_0.9fr]">
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-50">
              <CalendarClock className="h-3.5 w-3.5" />
              {todayLabel}
            </p>
            <div className="space-y-2">
              <h2 className="font-display text-3xl tracking-[-0.05em] sm:text-4xl">
                {officeName ? `${officeName} is running on today's signal.` : "Today's workspace signal is ready."}
              </h2>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[24px] border border-white/20 bg-white/10 px-4 py-4 backdrop-blur-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Present rate</p>
              <p className="mt-2 font-display text-4xl tracking-[-0.05em]">{Math.round(presentRate)}%</p>
            </div>
            <div className="rounded-[24px] border border-white/20 bg-white/10 px-4 py-4 backdrop-blur-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Pending work</p>
              <p className="mt-2 font-display text-4xl tracking-[-0.05em]">{pendingTasks}</p>
            </div>
            <div className="rounded-[24px] border border-white/20 bg-white/10 px-4 py-4 backdrop-blur-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Open issues</p>
              <p className="mt-2 font-display text-4xl tracking-[-0.05em]">{openIssues}</p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <div className="rounded-[26px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Attendance coverage</p>
                <p className="mt-2 text-2xl font-semibold text-white">{Math.round(attendanceCoverage)}%</p>
              </div>
              <Users className="h-5 w-5 text-cyan-50/80" />
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-white" style={{ width: `${attendanceCoverage}%` }} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm text-cyan-50/80">
              <p>{lateToday} late</p>
              <p>{remoteToday} remote</p>
              <p>{leaveToday} on leave</p>
              <p>{absentToday} absent</p>
            </div>
          </div>

          <Link
            href="/summary"
            className="group rounded-[26px] border border-slate-950/45 bg-[linear-gradient(180deg,rgba(15,23,42,0.78)_0%,rgba(30,41,59,0.66)_100%)] p-4 backdrop-blur-md shadow-[0_18px_36px_-24px_rgba(15,23,42,0.9)] transition hover:-translate-y-0.5 hover:bg-[linear-gradient(180deg,rgba(15,23,42,0.88)_0%,rgba(30,41,59,0.76)_100%)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/75">Daily summary brief</p>
                <p className="mt-2 text-2xl font-semibold text-white">Open brief</p>
              </div>
              <ArrowRight className="h-5 w-5 text-cyan-50/80 transition group-hover:translate-x-0.5" />
            </div>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ── Main DashboardHome ─────────────────────────────────── */

export default function DashboardHome() {
  const { data: session } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const role = session?.user?.role;
  const isEmployee = role === "employee";

  const currentUserName = session?.user?.name ?? "Workspace user";
  const currentUserId = session?.user?.id ?? "guest";
  const currentUserFullName = currentUserName.toLowerCase();
  const currentUserFirstName = currentUserName.split(" ")[0]?.toLowerCase() ?? "";

  const officeTz = snapshot.office.timezone || "Asia/Dhaka";
  const today = formatDateKeyInTimeZone(new Date(), officeTz);
  const todayLabel = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const attendanceToday = snapshot.attendance.filter((e) => e.date === today);
  const meetingsToday = snapshot.meetings.filter((e) => e.date === today);
  const openIssues = snapshot.complaints.filter((e) => e.status !== "resolved");
  const activeTasks = snapshot.tasks.filter((e) => e.status !== "done");
  const presentTodayCount = attendanceToday.filter((e) => e.status === "present").length;
  const lateTodayCount = attendanceToday.filter((e) => e.status === "late").length;
  const remoteTodayCount = attendanceToday.filter((e) => e.status === "remote").length;
  const leaveTodayCount = attendanceToday.filter((e) => e.status === "on_leave").length;
  const absentTodayCount = attendanceToday.filter((e) => e.status === "absent").length;
  const teamSize = Math.max(snapshot.joinedUserIds.length, attendanceToday.length);
  const attendanceCoverage = teamSize > 0 ? (attendanceToday.length / teamSize) * 100 : 0;
  const presentRate = teamSize > 0 ? ((presentTodayCount + lateTodayCount) / teamSize) * 100 : 0;
  const urgentTaskCount = activeTasks.filter((e) => e.priority === "urgent").length;
  const blockedTaskCount = activeTasks.filter((e) => e.status === "blocked").length;

  const myAttendance = snapshot.attendance.filter((e) => e.userId === currentUserId);
  const myAttendanceToday = myAttendance.find((e) => e.date === today);
  const myComplaints = snapshot.complaints.filter((e) => {
    if (e.isAnonymous) return false;
    const author = e.authorLabel.toLowerCase();
    return author.includes(currentUserFullName) || (currentUserFirstName ? author.includes(currentUserFirstName) : false);
  });
  const myOpenIssues = myComplaints.filter((e) => e.status !== "resolved");

  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? "Good morning" : greetingHour < 17 ? "Good afternoon" : "Good evening";

  const unseenNoticeIds =
    typeof window === "undefined" || !currentUserId ? [] : getUnseenNoticeIds(snapshot.notices, currentUserId);

  // Manager analytics data
  const attendanceTrend = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    const key = date.toISOString().split("T")[0];
    const count = snapshot.attendance.filter((e) => e.date === key).length;
    return { day: date.toLocaleDateString("en-US", { weekday: "short" }), attendance: count, target: Math.max(8, Math.round(snapshot.office.capacity * 0.6)) };
  });
  const operationsMix = [
    { name: "Present", value: attendanceToday.filter((e) => e.status === "present").length, fill: "#14b8a6" },
    { name: "Remote", value: attendanceToday.filter((e) => e.status === "remote").length, fill: "#3b82f6" },
    { name: "Late", value: attendanceToday.filter((e) => e.status === "late").length, fill: "#f59e0b" },
    { name: "Leave", value: attendanceToday.filter((e) => e.status === "on_leave").length, fill: "#94a3b8" },
  ].filter((e) => e.value > 0);

  // Employee analytics
  const personalAttendanceTrend = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    const key = formatDateKeyInTimeZone(date, officeTz);
    const record = myAttendance.find((e) => e.date === key);
    const statusScores: Record<string, number> = { present: 1, remote: 1, late: 0.75, on_leave: 0.5, absent: 0 };
    return {
      day: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: officeTz }).format(date),
      logged: record ? 1 : 0,
      score: record ? (statusScores[record.status] ?? 0) : 0,
      status: record ? record.status.replace("_", " ") : "No record",
    };
  });

  const myAttendanceRows = myAttendance.map((r) => ({ date: r.date, status: r.status }));
  const presentCheckInLocked = isEmployee
    ? isPastLateThreshold(
        getCurrentMinutesInTimezone(officeTz),
        snapshot.settings.officeStartTime,
        snapshot.settings.officeEndTime,
        snapshot.settings.lateThresholdMinutes,
      )
    : false;

  // Inline check-in handler
  const handleInlineCheckIn = useCallback(async (status: AttendanceStatus, note?: string) => {
    const existing = snapshot.attendance.find((r) => r.date === today && r.userId === currentUserId);
    if (existing) throw new Error("Already checked in today.");

    const response = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, note }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Failed to check in.");

    setSnapshot((current) => ({
      ...current,
      attendance: [data.attendance, ...current.attendance],
    }));
  }, [currentUserId, snapshot.attendance, today, setSnapshot]);

  // Inline quick report handler
  const handleQuickReport = useCallback(async (type: string, description: string, isAnonymous: boolean) => {
    const chip = REPORT_CHIPS.find((c) => c.id === type);
    const chipLabel = chip?.label ?? type;
    const title = `${chipLabel} — quick report`;

    const response = await fetch("/api/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        description,
        category: chip?.category ?? "office_issue",
        isAnonymous,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Failed to submit report.");

    setSnapshot((current) => ({
      ...current,
      complaints: [data.complaint, ...current.complaints],
    }));
  }, [setSnapshot]);

  /* ── Employee view ──────────────────────────────────────── */

  if (isEmployee) {
    const myStreak = (() => {
      let streak = 0;
      let cursor = new Date();
      const MS_DAY = 86400000;
      const qualifying = new Set(["present", "remote", "late"]);
      for (let _s = 0; _s < 370; _s++) {
        const key = formatDateKeyInTimeZone(cursor, officeTz);
        const dow = getWeekdayInTimeZone(cursor, officeTz);
        if (snapshot.settings.weekendDays.includes(dow)) { cursor = new Date(cursor.getTime() - MS_DAY); continue; }
        const rec = myAttendance.find((r) => r.date === key);
        if (rec && qualifying.has(rec.status)) { streak++; cursor = new Date(cursor.getTime() - MS_DAY); } else { break; }
      }
      return streak;
    })();

    const myPendingTasks = snapshot.tasks.filter(
      (t) => t.status !== "done" && t.assignedToName.toLowerCase().includes(currentUserFirstName),
    ).length;

    return (
      <div className="mx-auto max-w-7xl space-y-6 animate-fade-in-up">

        {/* ── Hero banner — matches manager gradient palette ── */}
        <section className="relative overflow-hidden rounded-[34px] border border-slate-200 bg-[linear-gradient(135deg,rgba(12,74,110,0.98)_0%,rgba(8,145,178,0.94)_52%,rgba(16,185,129,0.9)_100%)] p-5 text-white shadow-[0_34px_90px_-36px_rgba(8,47,73,0.72)] sm:p-6">
          <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_58%)]" />
          <div className="relative space-y-5">

            {/* Greeting row + stat chips */}
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div className="space-y-2">
                <p className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-50">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                </p>
                <h1 className="font-display text-3xl tracking-[-0.05em] sm:text-4xl">
                  {greeting}, {currentUserName.split(" ")[0] ?? "there"} 👋
                </h1>
                <p className="max-w-xl text-sm leading-6 text-cyan-50/80">
                  {myAttendanceToday
                    ? `You are checked in as ${myAttendanceToday.status.replace("_", " ")} today.`
                    : "You haven\'t checked in yet. Mark your attendance below."}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 xl:shrink-0">
                <div className="rounded-[22px] border border-white/20 bg-white/10 px-3.5 py-3.5 backdrop-blur-md">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Streak</p>
                  <p className="mt-2 font-display text-3xl tracking-[-0.05em]">{myStreak}</p>
                  <p className="mt-0.5 text-[10px] text-cyan-50/60">days</p>
                </div>
                <div className="rounded-[22px] border border-white/20 bg-white/10 px-3.5 py-3.5 backdrop-blur-md">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">My tasks</p>
                  <p className="mt-2 font-display text-3xl tracking-[-0.05em]">{myPendingTasks}</p>
                  <p className="mt-0.5 text-[10px] text-cyan-50/60">open</p>
                </div>
                <div className="rounded-[22px] border border-white/20 bg-white/10 px-3.5 py-3.5 backdrop-blur-md">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Notices</p>
                  <p className="mt-2 font-display text-3xl tracking-[-0.05em]">{unseenNoticeIds.length}</p>
                  <p className="mt-0.5 text-[10px] text-cyan-50/60">unread</p>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* ── Main grid ── */}
        <div className="grid items-stretch gap-5 xl:grid-cols-3">
          <div className="flex flex-col gap-5 xl:col-span-2">
            <AttendancePulse
              myAttendanceToday={myAttendanceToday}
              myAttendanceRows={myAttendanceRows}
              weekendDays={snapshot.settings.weekendDays}
              presentCheckInLocked={presentCheckInLocked}
              lateThresholdMinutes={snapshot.settings.lateThresholdMinutes}
              requireManagerApproval={snapshot.settings.requireManagerApproval}
              role={role}
              timezone={officeTz}
              onCheckedIn={handleInlineCheckIn}
            />
            <div className="flex-1">
              <EmployeePersonalAnalytics attendanceTrend={personalAttendanceTrend} />
            </div>
          </div>

          <div className="flex flex-col gap-5">
            <TodayGlance
              notices={snapshot.notices}
              unseenIds={unseenNoticeIds}
            />
            <div className="flex-1">
              <QuickReport
                myOpenIssues={myOpenIssues.map((c) => ({ id: c.id, title: c.title, status: c.status }))}
                onSubmit={handleQuickReport}
              />
            </div>
          </div>
        </div>

        <WorkspaceSchedule
          today={today}
          meetings={meetingsToday}
          breaks={snapshot.settings.scheduledBreaks}
          setSnapshot={setSnapshot}
        />
      </div>
    );
  }


  /* ── Manager / default view ─────────────────────────────── */

  return (
    <div className="mx-auto max-w-7xl space-y-8 animate-fade-in-up">
      <div className="grid items-stretch gap-5 xl:grid-cols-3">
        <div className="flex flex-col gap-5 xl:col-span-2">
          <ManagerOperationsPulse
            officeName={snapshot.office.name}
            todayLabel={todayLabel}
            presentRate={presentRate}
            attendanceCoverage={attendanceCoverage}
            lateToday={lateTodayCount}
            remoteToday={remoteTodayCount}
            leaveToday={leaveTodayCount}
            absentToday={absentTodayCount}
            pendingTasks={activeTasks.length}
            openIssues={openIssues.length}
          />

          <CommandCenterAnalytics
            attendanceTrend={attendanceTrend}
            operationsMix={operationsMix}
          />
        </div>

        <div className="flex flex-col gap-5">
          <AttendancePulse
            myAttendanceToday={myAttendanceToday}
            myAttendanceRows={myAttendanceRows}
            weekendDays={snapshot.settings.weekendDays}
            presentCheckInLocked={false}
            lateThresholdMinutes={snapshot.settings.lateThresholdMinutes}
            requireManagerApproval={snapshot.settings.requireManagerApproval}
            role={role}
            timezone={officeTz}
            onCheckedIn={handleInlineCheckIn}
          />

          <ManagerDailySummary
            compact
            officeName={snapshot.office.name}
            presentRate={attendanceToday.length > 0 ? (presentTodayCount / attendanceToday.length) * 100 : 0}
            attendanceToday={attendanceToday.length}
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
      </div>
    );
  }
