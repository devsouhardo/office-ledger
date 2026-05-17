"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { ArrowRight, Building2, Home, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, RoleLoadingState, SectionCard, StatusBadge } from "@/components/app/ui";
import { PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import { useWorkspaceStore, type AttendanceRecord } from "@/lib/workspace-store";

type CheckInType = "office" | "remote";

const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  remote: "Remote",
  on_leave: "On leave",
};

const STATUS_TONE: Record<string, "emerald" | "amber" | "sky" | "orange" | "rose" | "slate"> = {
  present: "emerald",
  late: "orange",
  remote: "sky",
  on_leave: "slate",
  absent: "rose",
};

function formatTime(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function todayKey(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const totalItems = rows.length;
  const totalPages = totalItems > 0 ? Math.ceil(totalItems / pageSize) : 1;
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { rows: rows.slice(start, start + pageSize), totalItems, totalPages, page: safePage };
}

export default function AttendancePage() {
  const { data: session, status: sessionStatus } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [todayLogPage, setTodayLogPage] = useState(1);
  const [todayLogPageSize, setTodayLogPageSize] = useState(10);

  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isManager = role === "manager" || role === "superadmin";
  const isOwner = Boolean(session?.user?.isSupermanager);
  const currentUserId = session?.user?.appUserId ?? session?.user?.id ?? "";
  const today = todayKey(snapshot.office.timezone || "Asia/Dhaka");
  const todayRecords = snapshot.attendance.filter((record) => record.date === today);
  const paginatedTodayRecords = useMemo(
    () => paginateRows(todayRecords, todayLogPage, todayLogPageSize),
    [todayRecords, todayLogPage, todayLogPageSize],
  );
  const myTodayRecord = todayRecords.find((record) => record.userId === currentUserId);
  const pendingApprovals = snapshot.attendance.filter(
    (record) =>
      record.status === "late" ||
      (record.status === "remote" && record.remoteApprovalStatus === "pending") ||
      (record.status === "remote" && record.managerApproved === false),
  );

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/attendance", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && Array.isArray(data.attendance)) {
        setSnapshot((current) => ({ ...current, attendance: data.attendance as AttendanceRecord[] }));
      }
    } finally {
      setLoading(false);
    }
  }, [setSnapshot]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const handleCheckIn = async (checkInType: CheckInType) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkInType, note: note.trim() || undefined, lateReason: note.trim() || undefined }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to check in.");
        return;
      }
      const attendance = data.attendance as AttendanceRecord;
      setSnapshot((current) => ({
        ...current,
        attendance: [
          attendance,
          ...current.attendance.filter(
            (record) =>
              record.id !== attendance.id &&
              !(record.userId === attendance.userId && record.date === attendance.date),
          ),
        ],
      }));
      setNote("");
    } catch {
      setError("Failed to check in.");
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (attendanceId: string, action: "approve_remote" | "reject_remote" | "excuse_late" | "keep_late") => {
    setReviewingId(attendanceId);
    setError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attendanceId, action, note: action === "reject_remote" ? "Remote request rejected" : undefined }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update attendance.");
        return;
      }
      setSnapshot((current) => ({
        ...current,
        attendance: current.attendance.map((record) => (record.id === attendanceId ? (data.attendance as AttendanceRecord) : record)),
      }));
    } catch {
      setError("Failed to update attendance.");
    } finally {
      setReviewingId(null);
    }
  };

  const presentCount = todayRecords.filter((record) => record.status === "present").length;
  const lateCount = todayRecords.filter((record) => record.status === "late").length;
  const remoteCount = todayRecords.filter((record) => record.status === "remote").length;
  const checkedOutCount = todayRecords.filter((record) => Boolean(record.checkOut)).length;

  if (sessionStatus === "loading" || !role) {
    return <RoleLoadingState title="Loading attendance" description="Checking your owner, manager, or employee role before showing attendance tools." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Attendance"
        title={isOwner ? "Attendance report" : "Today’s attendance"}
        description={isOwner ? "You are exempt from personal check-in. Monitor attendance from the tracker." : `Office and remote check-in for ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}.`}
        actions={
          <button className="cta-secondary" onClick={() => void loadAttendance()}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="surface-card p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-400">Present</p><p className="mt-2 text-3xl font-semibold text-slate-900">{presentCount}</p></div>
        <div className="surface-card p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-400">Late</p><p className="mt-2 text-3xl font-semibold text-slate-900">{lateCount}</p></div>
        <div className="surface-card p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-400">Remote</p><p className="mt-2 text-3xl font-semibold text-slate-900">{remoteCount}</p></div>
        <div className="surface-card p-4"><p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-400">Checked out</p><p className="mt-2 text-3xl font-semibold text-slate-900">{checkedOutCount}</p></div>
      </div>

      {isOwner ? (
        <SectionCard title="Owner attendance access" description="Organization owners do not need to check in or request leave.">
          <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
            <p className="font-semibold text-emerald-900">You are exempt from attendance check-in.</p>
            <p className="mt-2 text-sm text-emerald-800">Use Attendance Tracker to review employees and regular managers.</p>
            <Link href="/attendance-tracker" className="cta-primary mt-5 w-fit">Open Attendance Tracker <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </SectionCard>
      ) : (
        <SectionCard title={myTodayRecord ? "Your check-in" : "Check in"} description="Choose Office or Remote. The system decides whether the check-in is on time or late.">
          {myTodayRecord ? (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge label={STATUS_LABEL[myTodayRecord.status] ?? myTodayRecord.status} tone={STATUS_TONE[myTodayRecord.status] ?? "slate"} />
                <p className="text-sm font-semibold text-slate-700">Checked in at {formatTime(myTodayRecord.checkIn)}</p>
              </div>
              {myTodayRecord.remoteApprovalStatus === "pending" ? <p className="mt-3 text-sm text-amber-700">Remote check-in is waiting for manager approval.</p> : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <button className="cta-primary justify-center py-4" disabled={busy} onClick={() => handleCheckIn("office")}><Building2 className="h-5 w-5" /> Check in Office</button>
                <button className="cta-secondary justify-center py-4" disabled={busy} onClick={() => handleCheckIn("remote")}><Home className="h-5 w-5" /> Check in Remote</button>
              </div>
              <label className="input-shell">
                <span className="input-label">Reason / note, optional</span>
                <textarea className="input-control min-h-24" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Use this for remote reason or late explanation." />
              </label>
              {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
            </div>
          )}
        </SectionCard>
      )}

      <SectionCard title="Today’s log" description={`${todayRecords.length} records for today.`}>
        {todayRecords.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-[0.22em] text-slate-400">
                <tr><th className="py-3 pr-4">Employee</th><th className="py-3 pr-4">Status</th><th className="py-3 pr-4">Check in</th><th className="py-3 pr-4">Approval</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedTodayRecords.rows.map((record) => (
                  <tr key={record.id}><td className="py-4 pr-4 font-semibold text-slate-900">{record.userName}</td><td className="py-4 pr-4"><StatusBadge label={STATUS_LABEL[record.status] ?? record.status} tone={STATUS_TONE[record.status] ?? "slate"} /></td><td className="py-4 pr-4">{formatTime(record.checkIn)}</td><td className="py-4 pr-4 text-xs font-semibold">{record.remoteApprovalStatus === "pending" ? "Pending" : record.managerApproved ? "Approved" : "Not approved"}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="mt-5">
              <PaginationControls
                page={paginatedTodayRecords.page}
                pageSize={todayLogPageSize}
                totalItems={paginatedTodayRecords.totalItems}
                totalPages={paginatedTodayRecords.totalPages}
                busy={loading}
                onPageChange={setTodayLogPage}
                onPageSizeChange={(nextSize) => {
                  setTodayLogPageSize(nextSize);
                  setTodayLogPage(1);
                }}
              />
            </div>
          </div>
        ) : <EmptyState title="No check-ins yet" description="Attendance records for today will appear here." />}
      </SectionCard>

      {isManager ? (
        <SectionCard title="Pending approvals" description={`${pendingApprovals.length} late or remote items need review.`}>
          {pendingApprovals.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {pendingApprovals.map((record) => (
                <div key={record.id} className="rounded-3xl border border-slate-200 bg-white/70 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="font-semibold text-slate-900">{record.userName}</p><p className="mt-1 text-sm text-slate-500">{record.date} · {STATUS_LABEL[record.status] ?? record.status}</p><p className="mt-2 text-sm text-slate-600">{record.note || record.lateReason || "No reason provided."}</p></div>
                    <StatusBadge label={record.status === "remote" ? "Remote" : "Late"} tone={record.status === "remote" ? "sky" : "orange"} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {record.status === "remote" ? <><button className="cta-primary px-4 py-2 text-sm" disabled={reviewingId === record.id} onClick={() => handleReview(record.id, "approve_remote")}>Approve</button><button className="cta-secondary px-4 py-2 text-sm" disabled={reviewingId === record.id} onClick={() => handleReview(record.id, "reject_remote")}>Reject</button></> : <><button className="cta-primary px-4 py-2 text-sm" disabled={reviewingId === record.id} onClick={() => handleReview(record.id, "excuse_late")}>Excuse</button><button className="cta-secondary px-4 py-2 text-sm" disabled={reviewingId === record.id} onClick={() => handleReview(record.id, "keep_late")}>Keep late</button></>}
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState title="No approvals pending" description="Late and remote review items will appear here." />}
        </SectionCard>
      ) : null}
    </div>
  );
}
