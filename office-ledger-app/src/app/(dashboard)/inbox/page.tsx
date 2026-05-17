"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Inbox, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatCard, StatusBadge } from "@/components/app/ui";

type InboxItem = {
  id: string;
  sourceType?: string;
  title: string;
  priority: "High" | "Medium" | "Low";
  sourceHref: string;
  meta?: string;
  member?: { name?: string; employeeId?: string; department?: string; designation?: string; email?: string };
};
type InboxData = { needsDecision: InboxItem[]; needsReview: InboxItem[]; dailyExceptions: InboxItem[] }
type RawInboxItem = Partial<InboxItem> & { description?: string; status?: string; createdAt?: string; actions?: string[] }
type RawInboxPayload = Partial<InboxData> & { items?: RawInboxItem[] }

function priorityTone(priority: InboxItem["priority"]) {
  return priority === "High" ? "rose" : priority === "Medium" ? "amber" : "slate"
}

function sourceHref(item: RawInboxItem) {
  if (item.sourceHref) return item.sourceHref
  if (item.sourceType === "membership") return "/employees"
  if (item.sourceType === "leave_request" || item.sourceType === "half_day_request") return "/leave-requests"
  if (item.sourceType?.startsWith("attendance_")) return "/attendance-tracker"
  if (item.sourceType === "holiday_change_request" || item.sourceType === "holiday_request") return "/calendar"
  if (item.sourceType === "complaint") return "/complaints"
  return "/inbox"
}

function priorityFor(item: RawInboxItem): InboxItem["priority"] {
  if (item.priority) return item.priority
  if (item.sourceType === "membership" || item.sourceType === "holiday_change_request") return "High"
  if (item.sourceType?.startsWith("attendance_")) return "Medium"
  return "Low"
}

function normalizeItem(item: RawInboxItem): InboxItem {
  return {
    id: String(item.id ?? crypto.randomUUID()),
    sourceType: item.sourceType,
    title: item.title ?? "Inbox item",
    priority: priorityFor(item),
    sourceHref: sourceHref(item),
    meta: item.meta ?? item.description ?? item.status ?? "Needs review",
    member: item.member,
  }
}

function normalizeInboxData(payload: RawInboxPayload): InboxData {
  if (Array.isArray(payload.needsDecision) || Array.isArray(payload.needsReview) || Array.isArray(payload.dailyExceptions)) {
    return {
      needsDecision: (payload.needsDecision ?? []).map(normalizeItem),
      needsReview: (payload.needsReview ?? []).map(normalizeItem),
      dailyExceptions: (payload.dailyExceptions ?? []).map(normalizeItem),
    }
  }

  const items = (payload.items ?? []).map(normalizeItem)

  return {
    needsDecision: items.filter((item) => ["membership", "leave_request", "half_day_request", "holiday_change_request", "holiday_request"].includes(item.sourceType ?? "")),
    needsReview: items.filter((item) => item.sourceType === "complaint"),
    dailyExceptions: items.filter((item) => item.sourceType?.startsWith("attendance_")),
  }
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
        {item.sourceType === "half_day_request" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</button></> : null}
        {item.sourceType === "attendance_missing_checkout" ? <button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "review_missing_checkout")}>Mark reviewed</button> : null}
        {item.sourceType === "holiday_request" || item.sourceType === "holiday_change_request" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</button></> : null}
        {item.sourceType === "complaint" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "resolve")}>Resolve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={busyId === item.id} onClick={() => onAction(item, "review")}>Mark reviewing</button></> : null}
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
    if (response.ok) {
      const payload = await response.json()
      setData(normalizeInboxData(payload))
    }
    setLoading(false)
  };
  useEffect(() => { void load(); }, []);

  const act = async (item: InboxItem, action: string) => {
    setBusyId(item.id);
    setError("");
    try {
      let url = item.sourceHref;
      let body: Record<string, unknown> = { action };
      if (item.sourceType === "membership") url = `/api/memberships/${item.id}`;
      if (item.sourceType === "leave_request") { url = `/api/leave-requests/${item.id}`; body = { action, reviewNote: action === "reject" ? "Rejected from Inbox." : undefined, rejectionNote: action === "reject" ? "Rejected from Inbox." : undefined } }
      if (item.sourceType === "half_day_request") { url = `/api/leave-requests/${item.id}`; body = { action, requestKind: "half_day_request", reviewNote: action === "reject" ? "Rejected from Inbox." : undefined, rejectionNote: action === "reject" ? "Rejected from Inbox." : undefined } }
      if (item.sourceType === "attendance_remote" || item.sourceType === "attendance_late" || item.sourceType === "attendance_missing_checkout") { url = "/api/attendance"; body = { attendanceId: item.id, action, note: action === "reject_remote" ? "Rejected from Inbox." : undefined } }
      if (item.sourceType === "holiday_request" || item.sourceType === "holiday_change_request") { url = `/api/office-holidays/requests/${item.id}`; body = { action: action === "reject" ? "reject" : "approve", rejectionNote: action === "reject" ? "Rejected from Inbox." : undefined } }
      if (item.sourceType === "complaint") { url = "/api/complaints"; body = { complaintId: item.id, status: action === "resolve" ? "resolved" : "reviewing", resolutionNote: action === "resolve" ? "Resolved from Inbox." : undefined } }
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
