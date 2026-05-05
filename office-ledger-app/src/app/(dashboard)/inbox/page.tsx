"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Inbox, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/app/ui";

type InboxItem = {
  id: string;
  sourceType?: "membership" | "leave_request" | "attendance_remote" | "attendance_late" | "holiday_request" | "complaint";
  title: string;
  priority: "High" | "Medium" | "Low";
  sourceHref: string;
  meta?: string;
  member?: { name?: string; employeeId?: string; department?: string; designation?: string; email?: string };
};
type InboxData = { needsDecision: InboxItem[]; needsReview: InboxItem[]; dailyExceptions: InboxItem[] };

function priorityTone(priority: InboxItem["priority"]) {
  return priority === "High" ? "rose" : priority === "Medium" ? "amber" : "slate";
}

function ItemCard({ item, busyId, onAction }: { item: InboxItem; busyId: string | null; onAction: (item: InboxItem, action: string) => void }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white/70 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">{item.title}</p>
          {item.member ? <p className="mt-1 text-sm text-slate-500">{item.member.name} · {item.member.employeeId || "No ID"} · {item.member.department || "No department"}</p> : null}
          {item.meta ? <p className="mt-1 text-sm text-slate-500">{item.meta}</p> : null}
        </div>
        <StatusBadge label={item.priority} tone={priorityTone(item.priority)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {item.sourceType === "membership" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</button></> : null}
        {item.sourceType === "leave_request" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</button></> : null}
        {item.sourceType === "attendance_remote" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve_remote")}>Approve remote</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject_remote")}>Reject</button></> : null}
        {item.sourceType === "attendance_late" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "excuse_late")}>Mark excused</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "keep_late")}>Keep as late</button></> : null}
        {item.sourceType === "holiday_request" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</button></> : null}
        <Link className="cta-ghost px-4 py-2 text-sm" href={item.sourceHref}>Open source record</Link>
      </div>
    </div>
  );
}

export default function ManagerInboxPage() {
  const [data, setData] = useState<InboxData>({ needsDecision: [], needsReview: [], dailyExceptions: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    const response = await fetch("/api/manager/inbox", { cache: "no-store" });
    if (response.ok) setData(await response.json());
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const act = async (item: InboxItem, action: string) => {
    setBusyId(item.id);
    setError("");
    try {
      let url = item.sourceHref;
      let body: Record<string, unknown> = { action };
      if (item.sourceType === "membership") url = `/api/memberships/${item.id}`;
      if (item.sourceType === "leave_request") { url = `/api/leave-requests/${item.id}`; body = { action, reviewNote: action === "reject" ? "Rejected from Inbox." : undefined }; }
      if (item.sourceType === "attendance_remote" || item.sourceType === "attendance_late") { url = "/api/attendance"; body = { attendanceId: item.id, action, note: action === "reject_remote" ? "Rejected from Inbox." : undefined }; }
      if (item.sourceType === "holiday_request") { url = `/api/office-holidays/requests/${item.id}`; body = { decision: action === "reject" ? "reject" : "approve" }; }
      const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) { setError(result.error || "Failed to update item."); return; }
      await load();
    } catch {
      setError("Failed to update item.");
    } finally {
      setBusyId(null);
    }
  };

  const total = data.needsDecision.length + data.needsReview.length + data.dailyExceptions.length;
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader eyebrow="Manager Inbox" title="Things needing attention" description="A focused review surface. Actions update the original source records." actions={<button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button>} />
      <div className="grid gap-4 md:grid-cols-3"><StatCard label="Open items" value={String(total)} icon={Inbox} /><StatCard label="Needs decision" value={String(data.needsDecision.length)} icon={Inbox} /><StatCard label="Daily exceptions" value={String(data.dailyExceptions.length)} icon={Inbox} /></div>
      {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      {loading ? <EmptyState title="Loading inbox" description="Checking source modules for pending items." /> : null}
      {([['Needs Decision', data.needsDecision], ['Needs Review', data.needsReview], ['Daily Exceptions', data.dailyExceptions]] as const).map(([title, items]) => <SectionCard key={title} title={title} description="Open items only. Handled items are removed from the default view.">{items.length ? <div className="grid gap-4 md:grid-cols-2">{items.map((item) => <ItemCard key={`${title}-${item.id}`} item={item} busyId={busyId} onAction={act} />)}</div> : <EmptyState title="Nothing here" description="There are no open items in this section." />}</SectionCard>)}
    </div>
  );
}
