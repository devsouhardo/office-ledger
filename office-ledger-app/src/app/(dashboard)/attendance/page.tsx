"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { ArrowRight, Building2, CheckCircle2, Clock3, Home, LogOut, RefreshCw, Wifi } from "lucide-react";
import { EmptyState, InlineAlert, PageHeader, RoleLoadingState, SectionCard, StatCard, StatusBadge, PageContainer } from "@/components/app/ui";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import { useWorkspaceStore, type AttendanceRecord } from "@/lib/workspace-store";

type CheckInType = "office" | "remote";
const STATUS_LABEL: Record<string, string> = { present: "Present", late: "Late", absent: "Absent", remote: "Remote", on_leave: "On leave" };
const STATUS_TONE: Record<string, "success" | "warning" | "info" | "muted" | "danger"> = { present: "success", late: "warning", remote: "info", on_leave: "muted", absent: "danger" };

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
  const todayRecords = snapshot.attendance.filter((r) => r.date === today);
  const paginatedTodayRecords = useMemo(() => paginateRows(todayRecords, todayLogPage, todayLogPageSize), [todayRecords, todayLogPage, todayLogPageSize]);
  const myTodayRecord = todayRecords.find((r) => r.userId === currentUserId);
  const pendingApprovals = snapshot.attendance.filter((r) => r.status === "late" || (r.status === "remote" && r.remoteApprovalStatus === "pending") || (r.status === "remote" && r.managerApproved === false));

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/attendance", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && Array.isArray(data.attendance)) setSnapshot((current) => ({ ...current, attendance: data.attendance as AttendanceRecord[] }));
    } finally { setLoading(false); }
  }, [setSnapshot]);

  useEffect(() => { void loadAttendance(); }, [loadAttendance]);

  const handleCheckIn = async (checkInType: CheckInType) => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ checkInType, note: note.trim() || undefined, lateReason: note.trim() || undefined }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to check in."); return; }
      const attendance = data.attendance as AttendanceRecord;
      setSnapshot((current) => ({ ...current, attendance: [attendance, ...current.attendance.filter((r) => r.id !== attendance.id && !(r.userId === attendance.userId && r.date === attendance.date))] }));
      setNote("");
    } catch { setError("Failed to check in."); }
    finally { setBusy(false); }
  };

  const handleReview = async (attendanceId: string, action: "approve_remote" | "reject_remote" | "excuse_late" | "keep_late") => {
    setReviewingId(attendanceId); setError("");
    try {
      const response = await fetch("/api/attendance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attendanceId, action, note: action === "reject_remote" ? "Remote request rejected" : undefined }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to update attendance."); return; }
      setSnapshot((current) => ({ ...current, attendance: current.attendance.map((r) => r.id === attendanceId ? (data.attendance as AttendanceRecord) : r) }));
    } catch { setError("Failed to update attendance."); }
    finally { setReviewingId(null); }
  };

  const presentCount = todayRecords.filter((r) => r.status === "present").length;
  const lateCount = todayRecords.filter((r) => r.status === "late").length;
  const remoteCount = todayRecords.filter((r) => r.status === "remote").length;
  const checkedOutCount = todayRecords.filter((r) => Boolean(r.checkOut)).length;

  if (sessionStatus === "loading" || !role) {
    return <RoleLoadingState title="Loading attendance" description="Checking your role before showing attendance tools." />;
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Attendance"
        title={isOwner ? "Attendance report" : "Today's attendance"}
        description={isOwner ? "You are exempt from personal check-in. Monitor attendance from the tracker." : `Office and remote check-in for ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}.`}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAttendance()}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Present" value={String(presentCount)} icon={CheckCircle2} tone="success" featured={presentCount > 0} />
        <StatCard label="Late" value={String(lateCount)} icon={Clock3} tone="amber" featured={lateCount > 0} />
        <StatCard label="Remote" value={String(remoteCount)} icon={Wifi} tone="sky" featured={remoteCount > 0} />
        <StatCard label="Checked out" value={String(checkedOutCount)} icon={LogOut} tone="slate" />
      </div>

      {isOwner ? (
        <SectionCard title="Owner attendance access" description="Organization owners do not need to check in or request leave.">
          <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-5 space-y-3">
            <p className="font-semibold text-[var(--color-success-text)]">You are exempt from attendance check-in.</p>
            <p className="text-sm text-[var(--color-success-text)]/80">Use Attendance Tracker to review employees and regular managers.</p>
            <Button asChild size="sm">
              <Link href="/attendance-tracker">
                Open Attendance Tracker
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </SectionCard>
      ) : (
        <SectionCard title={myTodayRecord ? "Your check-in" : "Check in"} description="Choose Office or Remote. The system decides whether the check-in is on time or late.">
          {myTodayRecord ? (
            <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label={STATUS_LABEL[myTodayRecord.status] ?? myTodayRecord.status} tone={STATUS_TONE[myTodayRecord.status] ?? "muted"} />
                <p className="text-sm text-[var(--color-success-text)]">Checked in at {formatTime(myTodayRecord.checkIn)}</p>
              </div>
              {myTodayRecord.remoteApprovalStatus === "pending" && (
                <p className="text-sm text-[var(--color-warning-text)]">Remote check-in is waiting for manager approval.</p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Button className="h-12 justify-center" disabled={busy} onClick={() => void handleCheckIn("office")}>
                  <Building2 className="h-4 w-4" />
                  Check in Office
                </Button>
                <Button variant="outline" className="h-12 justify-center" disabled={busy} onClick={() => void handleCheckIn("remote")}>
                  <Home className="h-4 w-4" />
                  Check in Remote
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="att-note">Reason / note (optional)</Label>
                <Textarea id="att-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Use this for remote reason or late explanation." className="min-h-[4.5rem]" />
              </div>
              {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
            </div>
          )}
        </SectionCard>
      )}

      <SectionCard title="Today's log" description={`${todayRecords.length} records for today.`}>
        {todayRecords.length ? (
          <>
            <div className="data-table-frame">
              <div className="data-table-scroll">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)]">
                    <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Employee</th>
                    <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Status</th>
                    <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Check in</th>
                    <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {paginatedTodayRecords.rows.map((record) => (
                    <tr key={record.id}>
                      <td className="py-3 pr-4 font-medium text-[var(--color-foreground)]">{record.userName}</td>
                      <td className="py-3 pr-4"><StatusBadge label={STATUS_LABEL[record.status] ?? record.status} tone={STATUS_TONE[record.status] ?? "muted"} /></td>
                      <td className="py-3 pr-4 text-[var(--color-muted-foreground)]">{formatTime(record.checkIn)}</td>
                      <td className="py-3 text-xs text-[var(--color-muted-foreground)]">{record.remoteApprovalStatus === "pending" ? "Pending" : record.managerApproved ? "Approved" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
            <div className="mt-4">
              <PaginationControls
                page={paginatedTodayRecords.page} pageSize={todayLogPageSize}
                totalItems={paginatedTodayRecords.totalItems} totalPages={paginatedTodayRecords.totalPages}
                busy={loading} onPageChange={setTodayLogPage}
                onPageSizeChange={(nextSize) => { setTodayLogPageSize(nextSize); setTodayLogPage(1); }}
              />
            </div>
          </>
        ) : <EmptyState title="No check-ins yet" description="Attendance records for today will appear here." />}
      </SectionCard>

      {isManager && (
        <SectionCard title="Pending approvals" description={`${pendingApprovals.length} late or remote items need review.`}>
          {pendingApprovals.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {pendingApprovals.map((record) => (
                <div key={record.id} className={cn(
                  "rounded-lg border p-4 space-y-3 card-interactive",
                  record.status === "remote"
                    ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)]"
                    : "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
                )}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--color-foreground)]">{record.userName}</p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">{record.date} · {STATUS_LABEL[record.status] ?? record.status}</p>
                      <p className="text-sm text-[var(--color-muted-foreground)]">{record.note || record.lateReason || "No reason provided."}</p>
                    </div>
                    <StatusBadge label={record.status === "remote" ? "Remote" : "Late"} tone={record.status === "remote" ? "info" : "warning"} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {record.status === "remote" ? (
                      <>
                        <Button size="sm" disabled={reviewingId === record.id} onClick={() => void handleReview(record.id, "approve_remote")}>Approve</Button>
                        <Button variant="outline" size="sm" disabled={reviewingId === record.id} onClick={() => void handleReview(record.id, "reject_remote")}>Reject</Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" disabled={reviewingId === record.id} onClick={() => void handleReview(record.id, "excuse_late")}>Excuse</Button>
                        <Button variant="outline" size="sm" disabled={reviewingId === record.id} onClick={() => void handleReview(record.id, "keep_late")}>Keep late</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState title="No approvals pending" description="Late and remote review items will appear here." />}
        </SectionCard>
      )}
    </PageContainer>
  );
}
