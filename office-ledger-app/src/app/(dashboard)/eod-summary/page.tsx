"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clipboard, Clock, Home, Lock, RefreshCw, UserX, Users } from "lucide-react";
import { CalloutCard, InlineAlert, ListSkeleton, PageHeader, SectionCard, StatCard, StatusBadge, PageContainer } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type EodSummary = {
  expectedCount?: number; presentCount?: number; lateCount?: number;
  remoteCount?: number; approvedLeave?: number; absentCount?: number;
  openTaskCount?: number; openComplaintCount?: number; meetingCount?: number;
  holidayCount?: number; managerNote?: string; finalizedAt?: string;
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

  useEffect(() => { void load(); }, [load]);

  const reportText = summary
    ? `EOD Summary — ${date}\nExpected: ${summary.expectedCount ?? 0}\nPresent: ${summary.presentCount ?? 0}  Late: ${summary.lateCount ?? 0}  Remote: ${summary.remoteCount ?? 0}  Leave: ${summary.approvedLeave ?? 0}  Absent: ${summary.absentCount ?? 0}\nOpen tasks: ${summary.openTaskCount ?? 0}\nOpen complaints: ${summary.openComplaintCount ?? 0}\nMeetings: ${summary.meetingCount ?? 0}\nHolidays: ${summary.holidayCount ?? 0}${managerNote ? `\nNote: ${managerNote}` : ""}`
    : "";

  const copy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const finalize = async () => {
    setError("");
    const response = await fetch("/api/eod-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, managerNote }) });
    const data = await response.json();
    if (!response.ok) { setError(data.error || "Failed to finalize summary."); return; }
    setMode("finalized");
    setSummary(data.summary);
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="EOD Summary"
        title="End-of-day summary"
        description="Live preview first, then a locked finalized snapshot for the selected date."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      <SectionCard title="Date and status" description="Finalized summaries stay locked even if source modules change later.">
        <div className="flex flex-wrap items-center gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="eod-date">Date</Label>
            <Input id="eod-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          </div>
          <StatusBadge
            label={mode === "finalized" ? "Finalized snapshot" : "Live preview"}
            tone={mode === "finalized" ? "success" : "info"}
          />
          {mode === "finalized" && summary?.finalizedAt ? (
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
              <Lock className="h-3.5 w-3.5" />
              Finalized at {new Date(summary.finalizedAt).toLocaleString()}
            </span>
          ) : null}
        </div>
      </SectionCard>

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {mode === "finalized" ? (
        <InlineAlert tone="success">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />This summary has been finalized and is read-only.</span>
        </InlineAlert>
      ) : null}

      {loading ? <ListSkeleton rows={4} /> : null}

      {!loading && summary ? (
        <>
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Expected" value={String(summary.expectedCount ?? 0)} icon={Users} tone="slate" />
            <StatCard label="Present" value={String(summary.presentCount ?? 0)} icon={Clipboard} tone="success" featured />
            <StatCard label="Late" value={String(summary.lateCount ?? 0)} icon={Clock} tone="amber" featured={(summary.lateCount ?? 0) > 0} />
            <StatCard label="Remote" value={String(summary.remoteCount ?? 0)} icon={Home} tone="sky" featured={(summary.remoteCount ?? 0) > 0} />
            <StatCard label="On leave" value={String(summary.approvedLeave ?? 0)} icon={Clipboard} tone="slate" />
            <StatCard label="Absent" value={String(summary.absentCount ?? 0)} icon={UserX} tone="rose" featured={(summary.absentCount ?? 0) > 0} />
          </div>

          <SectionCard
            title="Manager note and report"
            description="Add a note before finalizing. After finalization, this snapshot is read-only."
            variant="featured"
            icon={Clipboard}
          >
            <div className="space-y-4">
              <Textarea
                value={managerNote}
                onChange={(e) => setManagerNote(e.target.value)}
                readOnly={mode === "finalized"}
                placeholder="Optional manager note"
                className="min-h-[5rem] bg-[var(--color-card)]"
              />
              <CalloutCard tone="muted" mono title="Report preview">
                {reportText}
              </CalloutCard>
              <div className="flex flex-wrap gap-2">
                <Button variant={copied ? "outline" : "default"} size="sm" onClick={copy}>
                  <Clipboard className="h-3.5 w-3.5" />
                  {copied ? "Copied" : "Copy report"}
                </Button>
                {mode !== "finalized" ? (
                  <Button variant="outline" size="sm" onClick={() => void finalize()}>
                    <Lock className="h-3.5 w-3.5" />
                    Finalize snapshot
                  </Button>
                ) : null}
              </div>
            </div>
          </SectionCard>
        </>
      ) : null}
    </PageContainer>
  );
}
