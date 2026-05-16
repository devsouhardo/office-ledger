"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { CalendarDays, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, RoleLoadingState, SectionCard, StatusBadge } from "@/components/app/ui";

type Tab = "full" | "half";
type StatusFilter = "pending" | "approved" | "rejected" | "all";
type LeaveRequest = {
  _id: string;
  requestKind: "full_day_leave" | "half_day_request";
  leaveType?: string;
  startDate?: string;
  endDate?: string;
  date?: string;
  halfDayPeriod?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  requestedDays: number;
  createdAt?: string;
};

const statusTone = { pending: "amber", approved: "emerald", rejected: "rose" } as const;

function describeRequest(item: LeaveRequest) {
  if (item.requestKind === "half_day_request") {
    return `Half-day: ${item.date ?? "—"} (${(item.halfDayPeriod ?? "first_half").replace("_", " ")})`;
  }
  return `${item.leaveType ?? "Leave"} leave: ${item.startDate ?? "—"} to ${item.endDate ?? "—"}`;
}

export default function LeaveRequestsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isEmployee = role === "employee";
  const isManager = role === "manager" || role === "superadmin";
  const [tab, setTab] = useState<Tab>("full");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [form, setForm] = useState({ leaveType: "sick", startDate: "", endDate: "", date: "", halfDayPeriod: "first_half", reason: "" });

  const load = useCallback(async () => {
    if (!role) return;
    const response = await fetch(`/api/leave-requests${isManager ? "?scope=workspace" : ""}`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      setItems(data.leaveRequests ?? []);
    }
  }, [isManager, role]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    const body = tab === "full"
      ? { requestKind: "full_day_leave", leaveType: form.leaveType, startDate: form.startDate, endDate: form.endDate, reason: form.reason }
      : { requestKind: "half_day_request", date: form.date, halfDayPeriod: form.halfDayPeriod, reason: form.reason };
    try {
      const response = await fetch("/api/leave-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Failed to submit request.");
      else {
        setForm({ leaveType: "sick", startDate: "", endDate: "", date: "", halfDayPeriod: "first_half", reason: "" });
        await load();
      }
    } catch {
      setError("Failed to submit request.");
    } finally {
      setSaving(false);
    }
  };

  const review = async (requestId: string, action: "approve" | "reject") => {
    setReviewingId(requestId);
    setError("");
    try {
      const response = await fetch(`/api/leave-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reviewNote: action === "reject" ? "Request rejected by manager." : "" }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to review request.");
        return;
      }
      await load();
    } catch {
      setError("Failed to review request.");
    } finally {
      setReviewingId(null);
    }
  };

  const filtered = useMemo(() => items.filter((item) => {
    const kindOk = tab === "full" ? item.requestKind === "full_day_leave" : item.requestKind === "half_day_request";
    const statusOk = statusFilter === "all" || item.status === statusFilter;
    return kindOk && statusOk;
  }), [items, tab, statusFilter]);

  if (sessionStatus === "loading" || !role) {
    return <RoleLoadingState title="Loading leave requests" description="Checking your workspace role before showing leave request tools." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Leave Requests"
        title={isEmployee ? "Request leave or half-day" : "Review leave and half-day requests"}
        description={isEmployee ? "Full-day leave affects sick/casual balance. Half-day requests adjust attendance only." : "Managers review employee requests here. Organization owners and managers do not submit leave requests for themselves."}
        actions={<button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button>}
      />

      <div className="flex flex-wrap gap-2">
        <button className={tab === "full" ? "cta-primary" : "cta-secondary"} onClick={() => setTab("full")}>Full-day Leave</button>
        <button className={tab === "half" ? "cta-primary" : "cta-secondary"} onClick={() => setTab("half")}>Half-day Requests</button>
      </div>

      {isEmployee ? (
        <SectionCard title={tab === "full" ? "Request full-day leave" : "Request half-day"} description={tab === "full" ? "Sick/casual leave counts against yearly balance." : "Half-day request counts as present with half-day performance impact."}>
          <form onSubmit={submit} className="space-y-4">
            {tab === "full" ? <div className="grid gap-4 md:grid-cols-3"><div className="input-shell"><label className="input-label">Leave type</label><select className="input-control" value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}><option value="sick">Sick</option><option value="casual">Casual</option></select></div><div className="input-shell"><label className="input-label">Start date</label><input className="input-control" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div><div className="input-shell"><label className="input-label">End date</label><input className="input-control" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div></div> : <div className="grid gap-4 md:grid-cols-2"><div className="input-shell"><label className="input-label">Date</label><input className="input-control" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div><div className="input-shell"><label className="input-label">Half</label><select className="input-control" value={form.halfDayPeriod} onChange={(e) => setForm({ ...form, halfDayPeriod: e.target.value })}><option value="first_half">First half</option><option value="second_half">Second half</option></select></div></div>}
            <div className="input-shell"><label className="input-label">Reason</label><textarea className="input-control min-h-24" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
            {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
            <button className="cta-primary" disabled={saving}><CalendarDays className="h-4 w-4" /> {saving ? "Submitting..." : "Submit request"}</button>
          </form>
        </SectionCard>
      ) : (
        <SectionCard title="Manager view" description="Self-service leave forms are hidden for managers and organization owners.">
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 text-sm font-semibold text-emerald-900">Review employee requests below. Your own leave is not tracked here.</div>
        </SectionCard>
      )}

      <SectionCard title={isEmployee ? (tab === "full" ? "Full-day leave history" : "Half-day request history") : "Workspace requests"} action={<div className="flex flex-wrap gap-2">{(["pending", "approved", "rejected", "all"] as StatusFilter[]).map((status) => <button key={status} className={statusFilter === status ? "cta-primary px-4 py-2 text-sm" : "cta-secondary px-4 py-2 text-sm"} onClick={() => setStatusFilter(status)}>{status}</button>)}</div>}>
        {error && !isEmployee ? <p className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
        {filtered.length ? <div className="grid gap-3">{filtered.map((item) => <div key={item._id} className="rounded-2xl border border-slate-200 bg-white/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-slate-900">{describeRequest(item)}</p><p className="mt-2 text-sm text-slate-500">{item.reason}</p></div><StatusBadge label={item.status} tone={statusTone[item.status]} /></div>{isManager && item.status === "pending" ? <div className="mt-4 flex flex-wrap gap-2"><button className="cta-primary px-4 py-2 text-sm" disabled={reviewingId === item._id} onClick={() => review(item._id, "approve")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={reviewingId === item._id} onClick={() => review(item._id, "reject")}>Reject</button></div> : null}</div>)}</div> : <EmptyState title="No requests yet" description="Matching requests will appear here." />}
      </SectionCard>
    </div>
  );
}
