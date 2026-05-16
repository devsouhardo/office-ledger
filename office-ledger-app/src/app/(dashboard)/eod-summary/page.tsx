"use client";

import { useCallback, useEffect, useState } from "react";
import { Clipboard, Lock, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/app/ui";

type EodSummary = {
  expectedCount?: number;
  presentCount?: number;
  lateCount?: number;
  remoteCount?: number;
  approvedLeave?: number;
  absentCount?: number;
  openTaskCount?: number;
  openComplaintCount?: number;
  meetingCount?: number;
  holidayCount?: number;
  managerNote?: string;
  finalizedAt?: string;
};

function todayKey() { return new Date().toISOString().slice(0, 10); }

export default function EODSummaryPage() {
  const [date, setDate] = useState(todayKey());
  const [mode, setMode] = useState<"live" | "finalized">("live");
  const [summary, setSummary] = useState<EodSummary | null>(null);
  const [managerNote, setManagerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const response = await fetch(`/api/eod-summary?date=${date}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) setError(data.error || "Failed to load summary.");
    else { setMode(data.mode); setSummary(data.summary); setManagerNote(data.summary?.managerNote ?? ""); }
    setLoading(false);
  }, [date]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const reportText = summary ? `EOD Summary - ${date}\nExpected: ${summary.expectedCount ?? 0}\nPresent: ${summary.presentCount ?? 0}, Late: ${summary.lateCount ?? 0}, Remote: ${summary.remoteCount ?? 0}, Approved Leave: ${summary.approvedLeave ?? 0}, Absent: ${summary.absentCount ?? 0}\nOpen tasks: ${summary.openTaskCount ?? 0}\nOpen complaints: ${summary.openComplaintCount ?? 0}\nMeetings: ${summary.meetingCount ?? 0}\nOffice holidays: ${summary.holidayCount ?? 0}\n${managerNote ? `Note: ${managerNote}` : ""}` : "";

  const copy = async () => { await navigator.clipboard.writeText(reportText); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const finalize = async () => {
    setError("");
    const response = await fetch("/api/eod-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, managerNote }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Failed to finalize summary."); return; }
    setMode("finalized");
    setSummary(data.summary);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader eyebrow="EOD Summary" title="End-of-day summary" description="Live preview first, then a locked finalized snapshot for the selected date." actions={<button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button>} />
      <SectionCard title="Date and status" description="Finalized summaries stay locked even if source modules change later.">
        <div className="flex flex-wrap items-center gap-3">
          <input className="input-control max-w-[180px]" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <StatusBadge label={mode === "finalized" ? "Finalized snapshot" : "Live preview"} tone={mode === "finalized" ? "emerald" : "sky"} />
          {mode === "finalized" && summary?.finalizedAt ? <span className="text-sm text-slate-500"><Lock className="mr-1 inline h-4 w-4" />Finalized at {new Date(summary.finalizedAt).toLocaleString()}</span> : null}
        </div>
      </SectionCard>
      {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      {loading || !summary ? <EmptyState title="Loading summary" description="Building the operational view from source records." /> : (
        <>
          <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Expected" value={String(summary.expectedCount ?? 0)} icon={Clipboard} />
            <StatCard label="Present" value={String(summary.presentCount ?? 0)} icon={Clipboard} />
            <StatCard label="Late" value={String(summary.lateCount ?? 0)} icon={Clipboard} />
            <StatCard label="Remote" value={String(summary.remoteCount ?? 0)} icon={Clipboard} />
            <StatCard label="On leave" value={String(summary.approvedLeave ?? 0)} icon={Clipboard} />
            <StatCard label="Absent" value={String(summary.absentCount ?? 0)} icon={Clipboard} />
          </div>
          <SectionCard title="Manager note and report" description="Add a note before finalizing. After finalization, this snapshot is read-only.">
            <textarea className="input-control min-h-28" value={managerNote} onChange={(event) => setManagerNote(event.target.value)} readOnly={mode === "finalized"} placeholder="Optional manager note" />
<div className="mt-4 rounded-3xl border border-[#c4bddb] bg-gradient-to-r from-[#a3dfd3] via-[#e8eef5] to-[#a8e6d8] p-5 font-mono text-sm leading-7 text-teal-800 shadow-[0_32px_80px_-38px_rgba(17,17,34,0.72)] whitespace-pre-wrap">
  {reportText}
</div>            <div className="mt-4 flex flex-wrap gap-2">
              <button className={copied ? "cta-secondary" : "cta-primary"} onClick={copy}><Clipboard className="h-4 w-4" /> {copied ? "Copied" : "Copy report"}</button>
              {mode !== "finalized" ? <button className="cta-secondary" onClick={() => void finalize()}><Lock className="h-4 w-4" /> Finalize snapshot</button> : null}
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}
