"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Clipboard, Clock, FileText, Lock, RefreshCw, Save } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/app/ui";

type JsonObject = Record<string, any>;

type EodApiResponse = {
  mode: "live" | "locked" | "finalized";
  summary?: JsonObject;
  eod?: {
    id?: string;
    snapshot?: JsonObject;
    current_snapshot?: JsonObject;
    post_lock_corrections?: JsonObject[];
    manager_note?: string | null;
    is_locked?: boolean;
    locked_at?: string | null;
    generated_at?: string | null;
  };
  error?: string;
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function numeric(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value: unknown) {
  const parsed = numeric(value);
  return Number.isInteger(parsed) ? String(parsed) : parsed.toFixed(2);
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
}

function getActiveSnapshot(data: EodApiResponse | null) {
  if (!data) return null;
  return (data.eod?.current_snapshot ?? data.summary ?? data.eod?.snapshot ?? null) as JsonObject | null;
}

function getLockedSnapshot(data: EodApiResponse | null) {
  if (!data?.eod?.is_locked) return null;
  return (data.eod.snapshot ?? null) as JsonObject | null;
}

function buildReportText(date: string, data: EodApiResponse | null, note: string) {
  const snapshot = getActiveSnapshot(data);
  if (!snapshot) return "";

  const attendance = snapshot.attendance ?? {};
  const tasks = snapshot.tasks ?? {};
  const complaints = snapshot.complaints ?? {};
  const meetings = snapshot.meetings ?? {};
  const holidays = snapshot.holidays ?? {};
  const corrections = snapshot.corrections ?? {};

  return [
    `EOD Summary - ${date}`,
    `Mode: ${data?.eod?.is_locked ? "Locked snapshot" : "Live preview"}`,
    `Expected units: ${formatNumber(attendance.expected_work_units)}`,
    `Worked units: ${formatNumber(attendance.worked_units)}`,
    `Present: ${formatNumber(attendance.present_count)}`,
    `Late: ${formatNumber(attendance.late_count)}`,
    `Remote: ${formatNumber(attendance.remote_count)}`,
    `Approved leave: ${formatNumber(attendance.approved_leave_units)}`,
    `Half-day units: ${formatNumber(attendance.half_day_units)}`,
    `Absent units: ${formatNumber(attendance.absent_units)}`,
    `Missing checkout: ${formatNumber(attendance.missing_checkout_count)}`,
    `Pending reviews: ${formatNumber(attendance.pending_review_count)}`,
    `Open tasks: ${formatNumber(tasks.open_tasks)}`,
    `Due today tasks: ${formatNumber(tasks.due_today_tasks)}`,
    `Open complaints: ${formatNumber(complaints.open_complaints)}`,
    `Scheduled meetings: ${formatNumber(meetings.scheduled_meetings)}`,
    `Office holidays: ${formatNumber(holidays.holiday_count)}`,
    `Corrections: ${formatNumber(corrections.correction_count)}`,
    note ? `Manager note: ${note}` : "Manager note: —",
  ].join("\n");
}

export default function EODSummaryPage() {
  const [date, setDate] = useState(todayKey());
  const [data, setData] = useState<EodApiResponse | null>(null);
  const [managerNote, setManagerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/eod-summary?date=${date}`, { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as EodApiResponse | null;
      if (!response.ok || !payload) throw new Error(payload?.error || "Failed to load summary.");
      setData(payload);
      setManagerNote(payload.eod?.manager_note ?? payload.summary?.managerNote ?? "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load summary.");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeSnapshot = getActiveSnapshot(data);
  const lockedSnapshot = getLockedSnapshot(data);
  const attendance = activeSnapshot?.attendance ?? {};
  const tasks = activeSnapshot?.tasks ?? {};
  const complaints = activeSnapshot?.complaints ?? {};
  const meetings = activeSnapshot?.meetings ?? {};
  const holidays = activeSnapshot?.holidays ?? {};
  const corrections = activeSnapshot?.corrections ?? {};
  const postLockCorrections = data?.eod?.post_lock_corrections ?? data?.summary?.postLockCorrections ?? [];
  const isLocked = Boolean(data?.eod?.is_locked || data?.mode === "locked" || data?.mode === "finalized");

  const reportText = useMemo(() => buildReportText(date, data, managerNote), [date, data, managerNote]);

  const copy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const saveNote = async () => {
    setSavingNote(true);
    setError("");
    try {
      const response = await fetch("/api/eod-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, managerNote }),
      });
      const payload = (await response.json().catch(() => null)) as EodApiResponse | null;
      if (!response.ok || !payload) throw new Error(payload?.error || "Failed to save manager note.");
      setData(payload);
      setManagerNote(payload.eod?.manager_note ?? payload.summary?.managerNote ?? managerNote);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to save manager note.");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="EOD Summary"
        title="End-of-day summary"
        description="Live during the day and automatically locked after the office end time. No manual finalization is required."
        actions={<button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button>}
      />

      <SectionCard title="Date and lock status" description="The locked snapshot is preserved. Later corrections are shown separately instead of silently changing the locked report.">
        <div className="flex flex-wrap items-center gap-3">
          <input className="input-control max-w-[180px]" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <StatusBadge label={isLocked ? "Locked snapshot" : "Live preview"} tone={isLocked ? "emerald" : "sky"} />
          {isLocked ? <span className="text-sm text-slate-500"><Lock className="mr-1 inline h-4 w-4" />Locked at {formatDateTime(data?.eod?.locked_at)}</span> : <span className="text-sm text-slate-500"><Clock className="mr-1 inline h-4 w-4" />Locks automatically after office end time</span>}
        </div>
      </SectionCard>

      {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}

      {loading || !activeSnapshot ? <EmptyState title="Loading summary" description="Building the operational view from source records." /> : (
        <>
          <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Expected units" value={formatNumber(attendance.expected_work_units)} icon={Clipboard} />
            <StatCard label="Worked units" value={formatNumber(attendance.worked_units)} icon={Clipboard} />
            <StatCard label="Present" value={formatNumber(attendance.present_count)} icon={Clipboard} />
            <StatCard label="Late" value={formatNumber(attendance.late_count)} icon={Clipboard} />
            <StatCard label="Remote" value={formatNumber(attendance.remote_count)} icon={Clipboard} />
            <StatCard label="Absent units" value={formatNumber(attendance.absent_units)} icon={Clipboard} />
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Pending reviews" value={formatNumber(attendance.pending_review_count)} icon={FileText} />
            <StatCard label="Open tasks" value={formatNumber(tasks.open_tasks)} icon={FileText} />
            <StatCard label="Open complaints" value={formatNumber(complaints.open_complaints)} icon={FileText} />
            <StatCard label="Corrections" value={formatNumber(corrections.correction_count)} icon={FileText} />
          </div>

          <SectionCard title="Operational details" description="These values come from the same SQL resolver used by Performance Index.">
            <div className="grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Approved leave</p><p className="text-slate-500">{formatNumber(attendance.approved_leave_units)} units</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Half-day</p><p className="text-slate-500">{formatNumber(attendance.half_day_units)} units</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Missing checkout</p><p className="text-slate-500">{formatNumber(attendance.missing_checkout_count)} records</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Meetings</p><p className="text-slate-500">{formatNumber(meetings.scheduled_meetings)} scheduled</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Holidays</p><p className="text-slate-500">{formatNumber(holidays.holiday_count)} active</p></div>
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4"><p className="font-semibold text-slate-900">Post-lock corrections</p><p className="text-slate-500">{postLockCorrections.length} after lock</p></div>
            </div>
          </SectionCard>

          {lockedSnapshot ? (
            <SectionCard title="Locked snapshot preserved" description="This is the official saved snapshot for the selected date. Current source records may differ after corrections.">
              <pre className="max-h-80 overflow-auto rounded-3xl border border-slate-200 bg-slate-950 p-4 text-xs leading-6 text-slate-100">{JSON.stringify(lockedSnapshot, null, 2)}</pre>
            </SectionCard>
          ) : null}

          <SectionCard title="Manager note and copy report" description={isLocked ? "The note is locked because the office day has ended. Copy remains available." : "Save the manager note before the day locks automatically."}>
            <textarea className="input-control min-h-28" value={managerNote} onChange={(event) => setManagerNote(event.target.value)} readOnly={isLocked} placeholder="Optional manager note" />
            <div className="mt-4 rounded-3xl border border-[#c4bddb] bg-gradient-to-r from-[#a3dfd3] via-[#e8eef5] to-[#a8e6d8] p-5 font-mono text-sm leading-7 text-teal-800 shadow-[0_32px_80px_-38px_rgba(17,17,34,0.72)] whitespace-pre-wrap">
              {reportText}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={copied ? "cta-secondary" : "cta-primary"} onClick={copy}><Clipboard className="h-4 w-4" /> {copied ? "Copied" : "Copy report"}</button>
              {!isLocked ? <button className="cta-secondary" onClick={() => void saveNote()} disabled={savingNote}><Save className="h-4 w-4" /> {savingNote ? "Saving..." : "Save note"}</button> : null}
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}
