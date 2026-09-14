"use client";

import {
  CheckCircle2,
  Clipboard,
  Clock,
  FileText,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalloutCard,
  EmptyState,
  InlineAlert,
  ListSkeleton,
  MetricStrip,
  PageContainer,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateKeyInTimeZone } from "@/lib/manager-reporting";
import { useWorkspaceSlice } from "@/lib/workspace-store";

/* ── Types ─────────────────────────────────────────────────── */

type JsonObject = Record<string, unknown>;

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

/* ── Helpers ───────────────────────────────────────────────── */

function numeric(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function fmt(value: unknown) {
  const n = numeric(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

function getActiveSnapshot(data: EodApiResponse | null): JsonObject | null {
  if (!data) return null;
  return (data.eod?.current_snapshot ??
    data.summary ??
    data.eod?.snapshot ??
    null) as JsonObject | null;
}

function buildReportText(date: string, data: EodApiResponse | null, note: string) {
  const snap = getActiveSnapshot(data);
  if (!snap) return "";
  const att = (snap.attendance ?? {}) as JsonObject;
  const tasks = (snap.tasks ?? {}) as JsonObject;
  const comp = (snap.complaints ?? {}) as JsonObject;
  const meet = (snap.meetings ?? {}) as JsonObject;
  const hol = (snap.holidays ?? {}) as JsonObject;
  const corr = (snap.corrections ?? {}) as JsonObject;
  return [
    `EOD Summary: ${date}`,
    `Mode: ${data?.eod?.is_locked ? "Locked snapshot" : "Live preview"}`,
    "",
    `Expected: ${fmt(att.expected_work_units)}`,
    `Worked:   ${fmt(att.worked_units)}`,
    `Present: ${fmt(att.present_count)} (Late: ${fmt(att.late_count)} · Remote: ${fmt(att.remote_count)})`,
    `On leave: ${fmt(att.approved_leave_units)}  Half-day: ${fmt(att.half_day_units)}  Absent: ${fmt(att.absent_units)}`,
    `Missing checkout: ${fmt(att.missing_checkout_count)}  Pending reviews: ${fmt(att.pending_review_count)}`,
    "",
    `Open tasks: ${fmt(tasks.open_tasks)}  Due today: ${fmt(tasks.due_today_tasks)}`,
    `Open complaints: ${fmt(comp.open_complaints)}`,
    `Meetings: ${fmt(meet.scheduled_meetings)}  Holidays: ${fmt(hol.holiday_count)}`,
    `Official corrections: ${fmt(corr.correction_count)}`,
    note ? `\nNote: ${note}` : "",
  ]
    .filter((l) => l !== undefined)
    .join("\n");
}

/* ── Page ───────────────────────────────────────────────────── */

export default function EODSummaryPage() {
  const snapshot = { office: useWorkspaceSlice("office") };
  const [date, setDate] = useState(() =>
    formatDateKeyInTimeZone(new Date(), snapshot.office.timezone || "Asia/Dhaka"),
  );
  const [data, setData] = useState<EodApiResponse | null>(null);
  const [managerNote, setManagerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const requestId = ++loadSeq.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/eod-summary?date=${date}`, { cache: "no-store" });
      const payload = (await res.json().catch(() => null)) as EodApiResponse | null;
      if (!res.ok || !payload) throw new Error(payload?.error || "Failed to load summary.");
      if (requestId !== loadSeq.current) return;
      setData(payload);
      setManagerNote(
        payload.eod?.manager_note ?? (payload.summary?.managerNote as string | undefined) ?? "",
      );
    } catch (e) {
      if (requestId === loadSeq.current)
        setError(e instanceof Error ? e.message : "Failed to load summary.");
    } finally {
      if (requestId === loadSeq.current) setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const snap = getActiveSnapshot(data);
  const att = (snap?.attendance ?? {}) as JsonObject;
  const tasks = (snap?.tasks ?? {}) as JsonObject;
  const comp = (snap?.complaints ?? {}) as JsonObject;
  const meet = (snap?.meetings ?? {}) as JsonObject;
  const hol = (snap?.holidays ?? {}) as JsonObject;
  const corr = (snap?.corrections ?? {}) as JsonObject;
  const postLockCorrections =
    data?.eod?.post_lock_corrections ??
    (data?.summary?.postLockCorrections as JsonObject[] | undefined) ??
    [];
  const isLocked = Boolean(
    data?.eod?.is_locked || data?.mode === "locked" || data?.mode === "finalized",
  );

  const reportText = useMemo(
    () => buildReportText(date, data, managerNote),
    [date, data, managerNote],
  );

  const copy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const saveNote = async () => {
    setSavingNote(true);
    setError("");
    try {
      const res = await fetch("/api/eod-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, managerNote }),
      });
      const payload = (await res.json().catch(() => null)) as EodApiResponse | null;
      if (!res.ok || !payload) throw new Error(payload?.error || "Failed to save manager note.");
      setData(payload);
      setManagerNote(
        payload.eod?.manager_note ??
          (payload.summary?.managerNote as string | undefined) ??
          managerNote,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save manager note.");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="EOD Summary"
        title="End-of-day summary"
        description="Live during the day and automatically locked after the office end time. Later corrections are shown separately instead of silently changing the locked report."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      {/* Date + lock status */}
      <SectionCard
        title="Date and lock status"
        description="The locked snapshot is preserved. Official corrections after the lock are tracked separately."
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="eod-date">Date</Label>
            <Input
              id="eod-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-44"
            />
          </div>
          <StatusBadge
            label={isLocked ? "Locked snapshot" : "Live preview"}
            tone={isLocked ? "success" : "info"}
          />
          {isLocked ? (
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
              <Lock className="h-3.5 w-3.5" />
              Locked at {formatDateTime(data?.eod?.locked_at)}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
              <Clock className="h-3.5 w-3.5" />
              Locks automatically after office end time
            </span>
          )}
        </div>
      </SectionCard>

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {isLocked ? (
        <InlineAlert tone="success">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            This summary has been locked. Later corrections are tracked separately.
          </span>
        </InlineAlert>
      ) : null}

      {loading ? <ListSkeleton rows={4} /> : null}

      {!loading && !snap && !error ? (
        <EmptyState
          icon={FileText}
          title="No summary for this date yet"
          description="Pick a date with recorded attendance, or check back once the day has activity."
        />
      ) : null}

      {!loading && snap ? (
        <>
          {/* Attendance — one cohesive breakdown; non-zero exceptions tint, zeros stay quiet */}
          <SectionCard
            title="Attendance"
            description="Today's breakdown. Late, remote, and absent highlight only when there's something to notice."
          >
            <MetricStrip
              metrics={[
                {
                  label: "Expected",
                  value: fmt(att.expected_work_units),
                  tone: "muted",
                  href: `/attendance-tracker?date=${date}`,
                },
                {
                  label: "Present (total)",
                  value: fmt(att.present_count),
                  tone: "success",
                  href: `/attendance-tracker?date=${date}`,
                },
                {
                  label: "of which Late",
                  value: fmt(att.late_count),
                  tone: numeric(att.late_count) > 0 ? "warning" : "muted",
                  href: `/attendance-tracker?date=${date}&status=late`,
                },
                {
                  label: "of which Remote",
                  value: fmt(att.remote_count),
                  tone: numeric(att.remote_count) > 0 ? "info" : "muted",
                  href: `/attendance-tracker?date=${date}&status=remote`,
                },
                {
                  label: "On leave",
                  value: fmt(att.approved_leave_units),
                  tone: "muted",
                  href: `/attendance-tracker?date=${date}&status=on_leave`,
                },
                {
                  label: "Absent",
                  value: fmt(att.absent_units),
                  tone: numeric(att.absent_units) > 0 ? "danger" : "muted",
                  href: `/attendance-tracker?date=${date}&status=absent`,
                },
              ]}
            />
          </SectionCard>

          {/* Needs a decision — the few numbers that carry an action */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Pending reviews"
              value={fmt(att.pending_review_count)}
              icon={FileText}
              tone="amber"
              featured={numeric(att.pending_review_count) > 0}
              href="/inbox"
            />
            <StatCard
              label="Open tasks"
              value={fmt(tasks.open_tasks)}
              icon={FileText}
              tone="slate"
              href="/taskboard"
            />
            <StatCard
              label="Open complaints"
              value={fmt(comp.open_complaints)}
              icon={FileText}
              tone="rose"
              featured={numeric(comp.open_complaints) > 0}
              href="/complaints"
            />
            <StatCard
              label="Corrections"
              value={fmt(corr.correction_count)}
              icon={ShieldCheck}
              tone="brand"
              featured={numeric(corr.correction_count) > 0}
              href="/performance-index"
            />
          </div>

          {/* Operational details — a definition list, not another card grid */}
          <SectionCard
            title="Operational details"
            description="These values come from the same SQL resolver used by the Performance Index."
          >
            <dl className="divide-y divide-[var(--color-border)] text-sm">
              {[
                { label: "Worked", value: fmt(att.worked_units) },
                { label: "Half-days", value: fmt(att.half_day_units) },
                { label: "Missing checkout", value: `${fmt(att.missing_checkout_count)} records` },
                { label: "Meetings", value: `${fmt(meet.scheduled_meetings)} scheduled` },
                { label: "Holidays", value: `${fmt(hol.holiday_count)} active` },
                {
                  label: "Post-lock corrections",
                  value: `${postLockCorrections.length} after lock`,
                },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <dt className="text-[var(--color-muted-foreground)]">{label}</dt>
                  <dd className="font-medium tabular-nums text-[var(--color-foreground)]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </SectionCard>

          {/* Manager note + report */}
          <SectionCard
            title="Manager note and report"
            description={
              isLocked
                ? "The note is locked. Copy the report to share it."
                : "Add a note before the day locks automatically."
            }
            variant="featured"
            icon={Clipboard}
          >
            <div className="space-y-4">
              <Textarea
                value={managerNote}
                onChange={(e) => setManagerNote(e.target.value)}
                readOnly={isLocked}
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
                {!isLocked ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void saveNote()}
                    disabled={savingNote}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingNote ? "Saving…" : "Save note"}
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
