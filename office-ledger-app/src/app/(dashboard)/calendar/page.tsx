"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { ChevronLeft, ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import { EmptyState, PageHeader, RoleLoadingState, SectionCard, StatusBadge } from "@/components/app/ui";
import { useWorkspaceStore, type MeetingRecord } from "@/lib/workspace-store";

type Tab = "meetings" | "leave" | "holidays";
type Holiday = { _id: string; id?: string; date: string; title: string; note?: string; isActive?: boolean };
type HolidayRequest = { id: string; action: "create" | "edit" | "remove"; status: string; date: string; title: string; note?: string; holidayId?: string | null };
type LeaveRequest = { _id: string; requestKind: string; leaveType?: string; startDate?: string; endDate?: string; date?: string; halfDayPeriod?: string; status: string };

type CalendarDay = { date: string; day: number | null; isCurrentMonth: boolean; isToday: boolean; weekday: number };

function ymd(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function buildMonthDays(month: string): CalendarDay[] {
  const [yearRaw, monthRaw] = month.split("-").map(Number);
  const first = new Date(yearRaw, monthRaw - 1, 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const today = ymd(new Date());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const currentMonth = date.getMonth() === monthRaw - 1;
    return { date: ymd(date), day: currentMonth ? date.getDate() : null, isCurrentMonth: currentMonth, isToday: ymd(date) === today, weekday: date.getDay() };
  });
}

function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function shiftMonth(month: string, delta: number) {
  const [year, monthNo] = month.split("-").map(Number);
  const date = new Date(year, monthNo - 1 + delta, 1);
  return monthKey(date);
}

export default function CalendarPage() {
  const { data: session, status: sessionStatus } = useSession();
  const searchParams = useSearchParams();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [tab, setTab] = useState<Tab>((searchParams.get("tab") as Tab) || "meetings");
  const [month, setMonth] = useState(monthKey());
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [holidayRequests, setHolidayRequests] = useState<HolidayRequest[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [selectedDate, setSelectedDate] = useState(ymd(new Date()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isManager = role === "manager" || role === "superadmin";
  const isOwner = Boolean(session?.user?.isSupermanager || session?.user?.systemRole === "superadmin");
  const approvedLeaves = useMemo(() => leaveRequests.filter((request) => request.status === "approved"), [leaveRequests]);
  const meetings = useMemo(() => [...snapshot.meetings].sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)), [snapshot.meetings]);
  const holidayByDate = useMemo(() => new Map(holidays.map((holiday) => [holiday.date, holiday])), [holidays]);
  const pendingByDate = useMemo(() => new Map(holidayRequests.filter((request) => request.status === "pending").map((request) => [request.date, request])), [holidayRequests]);
  const monthDays = useMemo(() => buildMonthDays(month), [month]);
  const selectedHoliday = holidayByDate.get(selectedDate);
  const selectedPending = pendingByDate.get(selectedDate);

  const load = useCallback(async () => {
    setError("");
    const [meetingsResponse, holidaysResponse, leaveResponse, holidayRequestsResponse] = await Promise.all([
      fetch("/api/meetings", { cache: "no-store" }),
      fetch(`/api/office-holidays?month=${month}`, { cache: "no-store" }),
      fetch(`/api/leave-requests${isManager ? "?scope=workspace" : ""}`, { cache: "no-store" }),
      isManager ? fetch("/api/office-holidays/requests", { cache: "no-store" }) : Promise.resolve(null),
    ]);
    if (meetingsResponse.ok) {
      const data = await meetingsResponse.json();
      if (Array.isArray(data.meetings)) setSnapshot((current) => ({ ...current, meetings: data.meetings as MeetingRecord[] }));
    }
    if (holidaysResponse.ok) {
      const data = await holidaysResponse.json();
      setHolidays(data.holidays ?? []);
      setHolidayRequests(data.pendingRequests ?? []);
    }
    if (holidayRequestsResponse && holidayRequestsResponse.ok) {
      const data = await holidayRequestsResponse.json();
      setHolidayRequests(data.requests ?? []);
    }
    if (leaveResponse.ok) {
      const data = await leaveResponse.json();
      setLeaveRequests(data.leaveRequests ?? []);
    }
  }, [isManager, month, setSnapshot]);

  useEffect(() => { void load(); }, [load]);

  const markHoliday = async (date: string) => {
    if (!isManager) return;
    setSelectedDate(date);
    const existing = holidayByDate.get(date);
    const pending = pendingByDate.get(date);
    if (pending) return;
    setSaving(true);
    setError("");
    try {
      const response = existing
        ? await fetch(`/api/office-holidays/${existing._id ?? existing.id}`, { method: "DELETE" })
        : await fetch("/api/office-holidays", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, title: "Office Holiday", note: "" }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to update holiday."); return; }
      await load();
    } catch {
      setError("Failed to update holiday.");
    } finally {
      setSaving(false);
    }
  };

  const reviewHolidayRequest = async (requestId: string, decision: "approve" | "reject") => {
    setSaving(true);
    try {
      const response = await fetch(`/api/office-holidays/requests/${requestId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to review holiday request."); return; }
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (sessionStatus === "loading" || !role) {
    return <RoleLoadingState title="Loading calendar" description="Checking your workspace role before showing meetings, leave, and holidays." />;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <PageHeader eyebrow="Calendar" title="Calendar" description="Meetings, approved leave, and office holidays in one place. Pending requests stay in Inbox and source modules." actions={<button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button>} />

      <div className="flex flex-wrap gap-2">
        <button className={tab === "meetings" ? "cta-primary" : "cta-secondary"} onClick={() => setTab("meetings")}>Meetings</button>
        <button className={tab === "leave" ? "cta-primary" : "cta-secondary"} onClick={() => setTab("leave")}>Approved Leave</button>
        <button className={tab === "holidays" ? "cta-primary" : "cta-secondary"} onClick={() => setTab("holidays")}>Holiday Calendar</button>
      </div>

      {tab === "meetings" ? (
        <SectionCard title="Meetings" description="Confirmed meetings from the workspace schedule.">
          {meetings.length ? <div className="grid gap-3 md:grid-cols-2">{meetings.map((meeting) => <div key={meeting.id} className="rounded-3xl border border-slate-200 bg-white/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-900">{meeting.title}</p><p className="mt-1 text-sm text-slate-500">{formatDate(meeting.date)} · {meeting.startTime}–{meeting.endTime}</p><p className="mt-2 text-sm text-slate-600">{meeting.description || "No description"}</p></div><StatusBadge label="Meeting" tone="sky" /></div></div>)}</div> : <EmptyState title="No meetings" description="Confirmed meetings will appear here." />}
        </SectionCard>
      ) : null}

      {tab === "leave" ? (
        <SectionCard title="Approved Leave" description="Only approved leave appears here. Reasons and review notes are hidden from Calendar.">
          {approvedLeaves.length ? <div className="grid gap-3 md:grid-cols-2">{approvedLeaves.map((leave) => <div key={leave._id} className="rounded-3xl border border-slate-200 bg-white/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-900">{leave.requestKind === "half_day_request" ? "Approved half-day request" : `${leave.leaveType ?? "Approved"} leave`}</p><p className="mt-1 text-sm text-slate-500">{leave.requestKind === "half_day_request" ? `${formatDate(leave.date)} · ${(leave.halfDayPeriod ?? "first_half").replace("_", " ")}` : `${formatDate(leave.startDate)} to ${formatDate(leave.endDate)}`}</p></div><StatusBadge label="Approved" tone="emerald" /></div></div>)}</div> : <EmptyState title="No approved leave" description="Approved leave and half-day indicators will appear here." />}
        </SectionCard>
      ) : null}

      {tab === "holidays" ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <SectionCard title="Holiday Calendar" description="Click a date to mark or request an office holiday. Weekends are shown separately.">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button className="cta-secondary px-3" onClick={() => setMonth((current) => shiftMonth(current, -1))}><ChevronLeft className="h-4 w-4" /></button>
                <h2 className="font-display min-w-[180px] text-center text-2xl tracking-[-0.04em] text-slate-900">{monthLabel(month)}</h2>
                <button className="cta-secondary px-3" onClick={() => setMonth((current) => shiftMonth(current, 1))}><ChevronRight className="h-4 w-4" /></button>
              </div>
              <input className="input-control max-w-[170px]" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
            </div>
            <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day) => <div key={day}>{day}</div>)}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-2">
              {monthDays.map((day) => {
                const holiday = holidayByDate.get(day.date);
                const pending = pendingByDate.get(day.date);
                const isWeekend = snapshot.settings.weekendDays.includes(day.weekday);
                return (
                  <button
                    key={day.date}
                    type="button"
                    disabled={!day.isCurrentMonth || saving || !isManager}
                    onClick={() => void markHoliday(day.date)}
                    className={`min-h-[96px] rounded-3xl border p-3 text-left transition ${!day.isCurrentMonth ? "border-transparent bg-transparent" : holiday ? "border-emerald-300 bg-emerald-50 text-emerald-900" : pending ? "border-amber-300 bg-amber-50 text-amber-900" : isWeekend ? "border-slate-200 bg-slate-100/80 text-slate-500" : "border-slate-200 bg-white/80 hover:-translate-y-0.5 hover:border-cyan-300 hover:bg-cyan-50/70"} ${selectedDate === day.date ? "ring-2 ring-[#5356ac]/40" : ""}`}
                  >
                    {day.day ? <><span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${day.isToday ? "bg-[#413663] text-white" : "bg-white/70"}`}>{day.day}</span><div className="mt-2 space-y-1 text-xs font-semibold">{holiday ? <p>{holiday.title}</p> : null}{pending ? <p>{pending.action} pending</p> : null}{isWeekend && !holiday ? <p>Weekend</p> : null}</div></> : null}
                  </button>
                );
              })}
            </div>
            {error ? <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
          </SectionCard>

          <div className="space-y-6">
            <SectionCard title="Selected day" description={formatDate(selectedDate)}>
              <div className="space-y-3">
                <p className="text-sm text-slate-600">{selectedHoliday ? `${selectedHoliday.title} is an approved office holiday.` : selectedPending ? `A ${selectedPending.action} request is pending review.` : "This is currently a working day unless it is a configured weekend."}</p>
                <div className="flex flex-wrap gap-2">
                  {selectedHoliday ? <StatusBadge label="Office holiday" tone="emerald" /> : null}
                  {selectedPending ? <StatusBadge label="Pending approval" tone="amber" /> : null}
                  {snapshot.settings.weekendDays.includes(new Date(`${selectedDate}T00:00:00`).getDay()) ? <StatusBadge label="Weekend" tone="slate" /> : null}
                </div>
                {isManager ? <p className="text-xs leading-5 text-slate-500">Click the date in the calendar to mark or remove. Owner changes apply immediately; manager changes are sent for owner approval.</p> : <p className="text-xs leading-5 text-slate-500">Employees can view approved holidays. Managers control office-off days.</p>}
              </div>
            </SectionCard>

            {isOwner ? (
              <SectionCard title="Pending holiday approvals" description="Review create, edit, and removal requests before they affect attendance and leave calculations.">
                {holidayRequests.filter((request) => request.status === "pending").length ? <div className="space-y-3">{holidayRequests.filter((request) => request.status === "pending").map((request) => <div key={request.id} className="rounded-3xl border border-amber-200 bg-amber-50/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-900">{request.title}</p><p className="mt-1 text-sm text-slate-600">{request.action} · {formatDate(request.date)}</p></div><button className="rounded-full border border-rose-200 bg-white p-2 text-rose-600" onClick={() => void reviewHolidayRequest(request.id, "reject")} disabled={saving}><Trash2 className="h-4 w-4" /></button></div><div className="mt-3 flex gap-2"><button className="cta-primary py-2 text-sm" onClick={() => void reviewHolidayRequest(request.id, "approve")} disabled={saving}>Approve</button><button className="cta-secondary py-2 text-sm" onClick={() => void reviewHolidayRequest(request.id, "reject")} disabled={saving}>Reject</button></div></div>)}</div> : <EmptyState title="No holiday approvals" description="Pending holiday changes will appear here." />}
              </SectionCard>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
