"use client";

import { ChevronLeft, ChevronRight, RefreshCw, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EmptyState,
  PageContainer,
  PageHeader,
  RoleLoadingState,
  SectionCard,
  StatusBadge,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import {
  type MeetingRecord,
  updateWorkspaceSnapshot,
  useWorkspaceSlice,
} from "@/lib/workspace-store";

type Tab = "meetings" | "leave" | "holidays";
type Holiday = {
  _id: string;
  id?: string;
  date: string;
  title: string;
  note?: string;
  isActive?: boolean;
};
type HolidayRequest = {
  id: string;
  action: "create" | "edit" | "remove";
  status: string;
  date: string;
  title: string;
  note?: string;
  holidayId?: string | null;
};
type LeaveRequest = {
  _id: string;
  requestKind: string;
  leaveType?: string;
  startDate?: string;
  endDate?: string;
  date?: string;
  halfDayPeriod?: string;
  status: string;
};
type CalendarDay = {
  date: string;
  day: number | null;
  isCurrentMonth: boolean;
  isToday: boolean;
  weekday: number;
};

function ymd(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}
function shiftMonth(month: string, delta: number) {
  const [year, monthNo] = month.split("-").map(Number);
  return monthKey(new Date(year, monthNo - 1 + delta, 1));
}
function buildMonthDays(month: string): CalendarDay[] {
  const [yearRaw, monthRaw] = month.split("-").map(Number);
  const first = new Date(yearRaw, monthRaw - 1, 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const today = ymd(new Date());
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const currentMonth = date.getMonth() === monthRaw - 1;
    return {
      date: ymd(date),
      day: currentMonth ? date.getDate() : null,
      isCurrentMonth: currentMonth,
      isToday: ymd(date) === today,
      weekday: date.getDay(),
    };
  });
}

export default function CalendarPage() {
  const { data: session, status: sessionStatus } = useSession();
  const searchParams = useSearchParams();
  const snapshot = {
    meetings: useWorkspaceSlice("meetings"),
    settings: useWorkspaceSlice("settings"),
  };
  const setSnapshot = updateWorkspaceSnapshot;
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
  const isOwner = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  const approvedLeaves = useMemo(
    () => leaveRequests.filter((r) => r.status === "approved"),
    [leaveRequests],
  );
  const meetings = useMemo(
    () =>
      [...snapshot.meetings].sort((a, b) =>
        `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`),
      ),
    [snapshot.meetings],
  );
  const holidayByDate = useMemo(
    () => new Map(holidays.filter((h) => h.isActive !== false).map((h) => [h.date, h])),
    [holidays],
  );
  const pendingByDate = useMemo(
    () => new Map(holidayRequests.filter((r) => r.status === "pending").map((r) => [r.date, r])),
    [holidayRequests],
  );
  const monthDays = useMemo(() => buildMonthDays(month), [month]);
  const selectedHoliday = holidayByDate.get(selectedDate);
  const selectedPending = pendingByDate.get(selectedDate);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const requestId = ++loadSeq.current;
    try {
      const [meetingsRes, holidaysRes, leaveRes, hReqRes] = await Promise.all([
        fetch("/api/meetings", { cache: "no-store" }),
        fetch(`/api/office-holidays?month=${month}`, { cache: "no-store" }),
        fetch(`/api/leave-requests${isManager ? "?scope=workspace" : ""}`, { cache: "no-store" }),
        isManager
          ? fetch("/api/office-holidays/requests", { cache: "no-store" })
          : Promise.resolve(null),
      ]);
      if (requestId !== loadSeq.current) return;
      if (meetingsRes.ok) {
        const d = await meetingsRes.json();
        if (Array.isArray(d.meetings))
          setSnapshot((c) => ({ ...c, meetings: d.meetings as MeetingRecord[] }));
      }
      if (holidaysRes.ok) {
        const d = await holidaysRes.json();
        setHolidays(d.holidays ?? []);
        setHolidayRequests(d.pendingRequests ?? []);
      }
      if (hReqRes?.ok) {
        const d = await hReqRes.json();
        setHolidayRequests(d.holidayRequests ?? d.requests ?? []);
      }
      if (leaveRes.ok) {
        const d = await leaveRes.json();
        setLeaveRequests(d.leaveRequests ?? []);
      }
      setError("");
    } catch {
      if (requestId === loadSeq.current) setError("Failed to load calendar data.");
    }
  }, [isManager, month, setSnapshot]);

  useEffect(() => {
    void load();
  }, [load]);

  const markHoliday = async (date: string) => {
    if (!isManager) return;
    setSelectedDate(date);
    if (pendingByDate.get(date)) {
      setError("A holiday change request is already pending for this date.");
      return;
    }
    const existing = holidayByDate.get(date);
    if (
      existing &&
      !window.confirm(`Remove ${existing.title} as an office holiday on ${formatDate(date)}?`)
    )
      return;
    setSaving(true);
    setError("");
    try {
      const response = existing
        ? await fetch(`/api/office-holidays/${existing._id ?? existing.id}`, { method: "DELETE" })
        : await fetch("/api/office-holidays", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ date, title: "Office Holiday", note: "" }),
          });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update holiday.");
        return;
      }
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
      const response = await fetch(`/api/office-holidays/requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: decision }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to review holiday request.");
        return;
      }
      await load();
    } catch {
      setError("Failed to review holiday request.");
    } finally {
      setSaving(false);
    }
  };

  if (sessionStatus === "loading" || !role)
    return (
      <RoleLoadingState title="Loading calendar" description="Checking your workspace role." />
    );

  const TABS = [
    ["meetings", "Meetings"],
    ["leave", "Approved leave"],
    ["holidays", "Holiday calendar"],
  ] as const;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Calendar"
        title="Calendar"
        description="Meetings, approved leave, and office holidays in one place."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap gap-0 border-b border-[var(--color-border)]">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={cn(
              "border-b-2 -mb-px px-4 py-2.5 text-sm font-medium transition",
              tab === key
                ? "border-[var(--color-primary)] text-[var(--color-primary-text)]"
                : "border-transparent text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
            )}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "meetings" && (
        <SectionCard title="Meetings" description="Confirmed meetings from the workspace schedule.">
          {meetings.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {meetings.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-[var(--color-border)] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--color-foreground)]">
                        {m.title}
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        {formatDate(m.date)} · {m.startTime}–{m.endTime}
                      </p>
                      {m.description && (
                        <p className="text-sm text-[var(--color-muted-foreground)]">
                          {m.description}
                        </p>
                      )}
                    </div>
                    <StatusBadge label="Meeting" tone="info" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No meetings" description="Confirmed meetings will appear here." />
          )}
        </SectionCard>
      )}

      {tab === "leave" && (
        <SectionCard title="Approved leave" description="Only approved leave appears here.">
          {approvedLeaves.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {approvedLeaves.map((leave) => (
                <div key={leave._id} className="rounded-lg border border-[var(--color-border)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--color-foreground)]">
                        {leave.requestKind === "half_day_request"
                          ? "Approved half-day"
                          : `${leave.leaveType ?? "Approved"} leave`}
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        {leave.requestKind === "half_day_request"
                          ? `${formatDate(leave.date)} · ${(leave.halfDayPeriod ?? "first_half").replace("_", " ")}`
                          : `${formatDate(leave.startDate)} to ${formatDate(leave.endDate)}`}
                      </p>
                    </div>
                    <StatusBadge label="Approved" tone="success" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No approved leave"
              description="Approved leave and half-day indicators will appear here."
            />
          )}
        </SectionCard>
      )}

      {tab === "holidays" && (
        <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
          <SectionCard
            title="Holiday calendar"
            description="Click a date to mark or request an office holiday."
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Previous month"
                  onClick={() => setMonth((c) => shiftMonth(c, -1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="min-w-[160px] text-center text-sm font-semibold text-[var(--color-foreground)]">
                  {monthLabel(month)}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label="Next month"
                  onClick={() => setMonth((c) => shiftMonth(c, 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <Input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="max-w-[160px]"
              />
            </div>

            <div className="grid grid-cols-7 text-center text-[10px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)] mb-2">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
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
                    aria-label={
                      day.day
                        ? holiday
                          ? `Remove office holiday on ${formatDate(day.date)}`
                          : `Mark ${formatDate(day.date)} as an office holiday`
                        : undefined
                    }
                    className={cn(
                      "min-h-[72px] rounded-lg border p-2 text-left text-xs transition",
                      !day.isCurrentMonth
                        ? "border-transparent bg-transparent cursor-default"
                        : holiday
                          ? "border-[var(--color-success-border)] bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                          : pending
                            ? "border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]"
                            : isWeekend
                              ? "border-[var(--color-border)] bg-[var(--color-muted)]/30 text-[var(--color-muted-foreground)]"
                              : "border-[var(--color-border)] hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary)]/5",
                      selectedDate === day.date && "ring-2 ring-[var(--color-primary)]/30",
                    )}
                  >
                    {day.day ? (
                      <>
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                            day.isToday
                              ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)]"
                              : "bg-white/70 text-[var(--color-foreground)]",
                          )}
                        >
                          {day.day}
                        </span>
                        <div className="mt-1 space-y-0.5 leading-4">
                          {holiday && <p className="font-medium text-[10px]">{holiday.title}</p>}
                          {pending && <p className="text-[10px]">{pending.action} pending</p>}
                          {isWeekend && !holiday && <p className="text-[10px]">Weekend</p>}
                        </div>
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {error && (
              <p className="mt-4 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
                {error}
              </p>
            )}
          </SectionCard>

          <div className="space-y-4">
            <SectionCard title="Selected day" description={formatDate(selectedDate)}>
              <div className="space-y-3">
                <p className="text-sm text-[var(--color-muted-foreground)]">
                  {selectedHoliday
                    ? `${selectedHoliday.title} is an approved office holiday.`
                    : selectedPending
                      ? `A holiday ${selectedPending.action} request is pending owner review.`
                      : "This is currently a working day unless it is a configured weekend."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedHoliday && <StatusBadge label="Office holiday" tone="success" />}
                  {selectedPending && <StatusBadge label="Pending approval" tone="warning" />}
                  {snapshot.settings.weekendDays.includes(
                    new Date(`${selectedDate}T00:00:00`).getDay(),
                  ) && <StatusBadge label="Weekend" tone="muted" />}
                </div>
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  {isManager
                    ? "Click the date in the calendar to mark or remove. Owner changes apply immediately; manager changes need owner approval."
                    : "Employees can view approved holidays. Managers control office-off days."}
                </p>
              </div>
            </SectionCard>

            {isOwner && (
              <SectionCard
                title="Pending holiday approvals"
                description="Review create and removal requests."
              >
                {holidayRequests.filter((r) => r.status === "pending").length ? (
                  <div className="space-y-3">
                    {holidayRequests
                      .filter((r) => r.status === "pending")
                      .map((request) => (
                        <div
                          key={request.id}
                          className="rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] p-3 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-[var(--color-foreground)]">
                                {request.title}
                              </p>
                              <p className="text-xs text-[var(--color-muted-foreground)]">
                                {request.action} · {formatDate(request.date)}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[var(--color-danger-text)]"
                              aria-label="Reject request"
                              onClick={() => void reviewHolidayRequest(request.id, "reject")}
                              disabled={saving}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={saving}
                              onClick={() => void reviewHolidayRequest(request.id, "approve")}
                            >
                              Approve
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={saving}
                              onClick={() => void reviewHolidayRequest(request.id, "reject")}
                            >
                              Reject
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <EmptyState
                    title="No holiday approvals"
                    description="Pending holiday changes will appear here."
                  />
                )}
              </SectionCard>
            )}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
