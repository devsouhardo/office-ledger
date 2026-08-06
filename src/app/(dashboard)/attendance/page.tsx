"use client";

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock3,
  Home,
  LogOut,
  RefreshCw,
  Wifi,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  EmptyState,
  InlineAlert,
  PageContainer,
  PageHeader,
  RoleLoadingState,
  SectionCard,
  StatCard,
  StatusBadge,
} from "@/components/app/ui";
import { PaginationControls } from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import {
  type AttendanceRecord,
  updateWorkspaceSnapshot,
  useWorkspaceSlice,
} from "@/lib/workspace-store";

type CheckInType = "office" | "remote";
type NetworkStatus = {
  isConfigured: boolean;
  hasActiveOfficeNetwork: boolean;
  officeNetworkCheckinEnabled: boolean;
  isOnApprovedOfficeNetwork: boolean;
  officeCheckInAvailable: boolean;
  remoteCheckInAvailable: boolean;
  remoteWorkAllowed: boolean;
  remoteReasonRequired: boolean;
  currentIpMasked: string | null;
  matchedNetworkLabel: string | null;
  message: string;
};
const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  remote: "Remote",
  on_leave: "On leave",
};
const STATUS_TONE: Record<string, "success" | "warning" | "caution" | "info" | "muted" | "danger"> =
  { present: "success", late: "caution", remote: "info", on_leave: "muted", absent: "danger" };

function formatTime(iso: string | undefined, timeZone: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
}
function todayKey(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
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
  const snapshot = {
    attendance: useWorkspaceSlice("attendance"),
    office: useWorkspaceSlice("office"),
  };
  const setSnapshot = updateWorkspaceSnapshot;
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [todayLogPage, setTodayLogPage] = useState(1);
  const [todayLogPageSize, setTodayLogPageSize] = useState(10);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<Set<string>>(new Set());
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus | null>(null);
  const [networkLoading, setNetworkLoading] = useState(false);
  const bulkInProgress = useRef(false);

  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isManager = role === "manager" || role === "superadmin";
  const isOwner = Boolean(session?.user?.isSupermanager);
  const currentUserId = session?.user?.appUserId ?? session?.user?.id ?? "";
  const officeTimezone = snapshot.office.timezone || "Asia/Dhaka";
  const today = todayKey(officeTimezone);
  const todayRecords = snapshot.attendance.filter((r) => r.date === today);
  const paginatedTodayRecords = paginateRows(todayRecords, todayLogPage, todayLogPageSize);
  const myTodayRecord = todayRecords.find((r) => r.userId === currentUserId);
  const pendingApprovals = snapshot.attendance.filter(
    (r) =>
      r.status === "late" ||
      (r.status === "remote" && r.remoteApprovalStatus === "pending") ||
      (r.status === "remote" && r.managerApproved === false),
  );

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/attendance", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && Array.isArray(data.attendance))
        setSnapshot((current) => ({
          ...current,
          attendance: data.attendance as AttendanceRecord[],
        }));
    } finally {
      setLoading(false);
    }
  }, [setSnapshot]);

  const loadNetworkStatus = useCallback(async () => {
    if (isOwner) return;
    setNetworkLoading(true);
    try {
      const response = await fetch("/api/attendance/network-status", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (response.ok) setNetworkStatus(data as NetworkStatus);
    } finally {
      setNetworkLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);
  useEffect(() => {
    void loadNetworkStatus();
  }, [loadNetworkStatus]);

  const handleCheckIn = async (checkInType: CheckInType) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkInType,
          note: note.trim() || undefined,
          lateReason: note.trim() || undefined,
        }),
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
            (r) =>
              r.id !== attendance.id &&
              !(r.userId === attendance.userId && r.date === attendance.date),
          ),
        ],
      }));
      setNote("");
      void loadNetworkStatus();
    } catch {
      setError("Failed to check in.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async (attendanceId: string) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attendanceId, action: "checkout" }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to check out.");
        return;
      }
      setSnapshot((current) => ({
        ...current,
        attendance: current.attendance.map((r) =>
          r.id === attendanceId ? (data.attendance as AttendanceRecord) : r,
        ),
      }));
    } catch {
      setError("Failed to check out.");
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (
    attendanceId: string,
    action:
      | "approve_remote"
      | "reject_remote"
      | "excuse_late"
      | "keep_late"
      | "review_missing_checkout",
    showError = true,
  ) => {
    setReviewingId(attendanceId);
    if (showError) setError("");
    try {
      const response = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attendanceId,
          action,
          note: action === "reject_remote" ? "Remote request rejected" : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (showError) setError(data.error || "Failed to update attendance.");
        return false;
      }
      setSnapshot((current) => ({
        ...current,
        attendance: current.attendance.map((r) =>
          r.id === attendanceId ? (data.attendance as AttendanceRecord) : r,
        ),
      }));
      setSelectedApprovalIds((current) => {
        const next = new Set(current);
        next.delete(attendanceId);
        return next;
      });
      return true;
    } catch {
      if (showError) setError("Failed to update attendance.");
      return false;
    } finally {
      if (!bulkInProgress.current) setReviewingId(null);
    }
  };

  const selectedApprovals = pendingApprovals.filter((record) => selectedApprovalIds.has(record.id));
  const selectedApprovalTypes = new Set(selectedApprovals.map((record) => record.status));
  const canBulkRemote =
    selectedApprovals.length > 0 &&
    selectedApprovalTypes.size === 1 &&
    selectedApprovalTypes.has("remote");
  const canBulkLate =
    selectedApprovals.length > 0 &&
    selectedApprovalTypes.size === 1 &&
    selectedApprovalTypes.has("late");

  const toggleSelectedApproval = (recordId: string) => {
    setSelectedApprovalIds((current) => {
      const next = new Set(current);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      return next;
    });
  };

  const bulkReview = async (
    action: "approve_remote" | "reject_remote" | "excuse_late" | "keep_late",
  ) => {
    if (selectedApprovals.length === 0) return;
    const label =
      action === "approve_remote"
        ? "Approve remote"
        : action === "reject_remote"
          ? "Reject remote"
          : action === "excuse_late"
            ? "Excuse late"
            : "Keep late";
    if (
      !window.confirm(
        `${label} for ${selectedApprovals.length} selected item${selectedApprovals.length > 1 ? "s" : ""}?`,
      )
    )
      return;
    setReviewingId("bulk");
    setError("");
    bulkInProgress.current = true;
    let failed = 0;
    try {
      for (const record of selectedApprovals) {
        const ok = await handleReview(record.id, action, false);
        if (!ok) failed += 1;
      }
    } finally {
      bulkInProgress.current = false;
      setReviewingId(null);
    }
    if (failed > 0) setError(`${selectedApprovals.length - failed} updated. ${failed} failed.`);
  };

  const presentCount = todayRecords.filter((r) => r.status === "present").length;
  const lateCount = todayRecords.filter((r) => r.status === "late").length;
  const remoteCount = todayRecords.filter((r) => r.status === "remote").length;
  const checkedOutCount = todayRecords.filter((r) => Boolean(r.checkOut)).length;
  // A rejected remote day is re-checkable on site — the server rewrites the row.
  const rejectedRemoteToday = myTodayRecord?.remoteApprovalStatus === "rejected";
  const officeCheckInDisabled =
    busy || networkLoading || networkStatus?.officeCheckInAvailable !== true;
  const remoteCheckInDisabled =
    busy || networkLoading || networkStatus?.remoteCheckInAvailable !== true;
  const networkAlertTone: "success" | "warning" | "danger" | "info" =
    !networkStatus?.officeNetworkCheckinEnabled
      ? "warning"
      : networkStatus?.officeCheckInAvailable
        ? "success"
        : networkStatus?.remoteCheckInAvailable
          ? "warning"
          : "danger";

  if (sessionStatus === "loading" || !role) {
    return (
      <RoleLoadingState
        title="Loading attendance"
        description="Checking your role before showing attendance tools."
      />
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Attendance"
        title={isOwner ? "Attendance report" : "Today's attendance"}
        description={
          isOwner
            ? "You are exempt from personal check-in. Monitor attendance from the tracker."
            : `Office and remote check-in for ${new Date().toLocaleDateString("en-US", { timeZone: officeTimezone, weekday: "long", month: "short", day: "numeric" })}.`
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void loadAttendance();
              void loadNetworkStatus();
            }}
          >
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Present"
          value={String(presentCount)}
          icon={CheckCircle2}
          tone="success"
          featured={presentCount > 0}
        />
        <StatCard
          label="Late"
          value={String(lateCount)}
          icon={Clock3}
          tone="amber"
          featured={lateCount > 0}
        />
        <StatCard
          label="Remote"
          value={String(remoteCount)}
          icon={Wifi}
          tone="sky"
          featured={remoteCount > 0}
        />
        <StatCard label="Checked out" value={String(checkedOutCount)} icon={LogOut} tone="slate" />
      </div>

      {isOwner ? (
        <SectionCard
          title="Owner attendance access"
          description="Organization owners do not need to check in or request leave."
        >
          <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-5 space-y-3">
            <p className="font-semibold text-[var(--color-success-text)]">
              You are exempt from attendance check-in.
            </p>
            <p className="text-sm text-[var(--color-success-text)]/80">
              Use Attendance Tracker to review employees and regular managers.
            </p>
            <Button asChild size="sm">
              <Link href="/attendance-tracker">
                Open Attendance Tracker
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </SectionCard>
      ) : (
        <SectionCard
          title={myTodayRecord ? "Your check-in" : "Check in"}
          description="Choose Office or Remote. The system decides whether the check-in is on time or late."
        >
          {myTodayRecord ? (
            <div
              className={cn(
                "rounded-lg border p-4 space-y-3",
                rejectedRemoteToday
                  ? "border-[var(--color-danger-border)] bg-[var(--color-danger-muted)]"
                  : "border-[var(--color-success-border)] bg-[var(--color-success-muted)]",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={STATUS_LABEL[myTodayRecord.status] ?? myTodayRecord.status}
                  tone={STATUS_TONE[myTodayRecord.status] ?? "muted"}
                />
                <p className="text-sm text-[var(--color-success-text)]">
                  Checked in at {formatTime(myTodayRecord.checkIn, officeTimezone)}
                  {myTodayRecord.checkOut
                    ? ` · Checked out at ${formatTime(myTodayRecord.checkOut, officeTimezone)}`
                    : null}
                </p>
              </div>
              {myTodayRecord.remoteApprovalStatus === "pending" && (
                <p className="text-sm text-[var(--color-warning-text)]">
                  Remote check-in is waiting for manager approval.
                </p>
              )}
              {rejectedRemoteToday ? (
                <>
                  <p className="text-sm text-[var(--color-danger-text)]">
                    Your remote check-in was rejected, so today does not count as worked. Check in
                    from the office to replace it.
                  </p>
                  <Button
                    className="h-10"
                    disabled={officeCheckInDisabled}
                    onClick={() => void handleCheckIn("office")}
                  >
                    <Building2 className="h-4 w-4" />
                    Check in Office
                  </Button>
                </>
              ) : myTodayRecord.checkOut ? null : (
                <Button
                  variant="outline"
                  className="h-10"
                  disabled={busy}
                  onClick={() => void handleCheckOut(myTodayRecord.id)}
                >
                  <LogOut className="h-4 w-4" />
                  {busy ? "Checking out..." : "Check out"}
                </Button>
              )}
              {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
            </div>
          ) : (
            <div className="space-y-4">
              {networkStatus ? (
                <InlineAlert tone={networkAlertTone}>
                  <span className="font-medium">{networkStatus.message}</span>
                  {networkStatus.currentIpMasked ? (
                    <span className="block text-xs opacity-80">
                      Current connection: {networkStatus.currentIpMasked}
                    </span>
                  ) : null}
                  {networkStatus.officeNetworkCheckinEnabled ? (
                    <span className="block text-xs opacity-80">Protection: enabled</span>
                  ) : (
                    <span className="block text-xs opacity-80">Protection: off</span>
                  )}
                  {networkStatus.matchedNetworkLabel ? (
                    <span className="block text-xs opacity-80">
                      Matched network: {networkStatus.matchedNetworkLabel}
                    </span>
                  ) : null}
                </InlineAlert>
              ) : networkLoading ? (
                <InlineAlert tone="info">Checking the current office network policy.</InlineAlert>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <Button
                  className="h-12 justify-center"
                  disabled={officeCheckInDisabled}
                  onClick={() => void handleCheckIn("office")}
                >
                  <Building2 className="h-4 w-4" />
                  Check in Office
                </Button>
                <Button
                  variant="outline"
                  className="h-12 justify-center"
                  disabled={remoteCheckInDisabled}
                  onClick={() => void handleCheckIn("remote")}
                >
                  <Home className="h-4 w-4" />
                  Check in Remote
                </Button>
              </div>
              {networkStatus?.remoteReasonRequired && !networkStatus.officeCheckInAvailable ? (
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  Remote check-in is available, but a reason is required by your office policy.
                </p>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="att-note">Reason / note (optional)</Label>
                <Textarea
                  id="att-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Use this for remote reason or late explanation."
                  className="min-h-[4.5rem]"
                />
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
                      <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        Employee
                      </th>
                      <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        Status
                      </th>
                      <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        Check in
                      </th>
                      <th className="py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        Approval
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {paginatedTodayRecords.rows.map((record) => (
                      <tr key={record.id}>
                        <td className="py-3 pr-4 font-medium text-[var(--color-foreground)]">
                          {record.userName}
                        </td>
                        <td className="py-3 pr-4">
                          <StatusBadge
                            label={STATUS_LABEL[record.status] ?? record.status}
                            tone={STATUS_TONE[record.status] ?? "muted"}
                          />
                        </td>
                        <td className="py-3 pr-4 text-[var(--color-muted-foreground)]">
                          {formatTime(record.checkIn, officeTimezone)}
                        </td>
                        <td className="py-3 text-xs text-[var(--color-muted-foreground)]">
                          {record.remoteApprovalStatus === "pending"
                            ? "Pending"
                            : record.managerApproved
                              ? "Approved"
                              : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="mt-4">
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
          </>
        ) : (
          <EmptyState
            title="No check-ins yet"
            description="Attendance records for today will appear here."
          />
        )}
      </SectionCard>

      {isManager && (
        <SectionCard
          title="Pending approvals"
          description={`${pendingApprovals.length} late or remote items need review.`}
        >
          {pendingApprovals.length ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
                <span className="text-xs font-semibold text-[var(--color-muted-foreground)]">
                  {selectedApprovals.length} selected
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    reviewingId !== null || selectedApprovals.length === pendingApprovals.length
                  }
                  onClick={() =>
                    setSelectedApprovalIds(new Set(pendingApprovals.map((record) => record.id)))
                  }
                >
                  Select all
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={reviewingId !== null || selectedApprovals.length === 0}
                  onClick={() => setSelectedApprovalIds(new Set())}
                >
                  Clear
                </Button>
                <div className="h-5 w-px bg-[var(--color-border)]" />
                {canBulkRemote ? (
                  <>
                    <Button
                      size="sm"
                      disabled={reviewingId !== null}
                      onClick={() => void bulkReview("approve_remote")}
                    >
                      Approve remote selected
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reviewingId !== null}
                      onClick={() => void bulkReview("reject_remote")}
                    >
                      Reject remote selected
                    </Button>
                  </>
                ) : null}
                {canBulkLate ? (
                  <>
                    <Button
                      size="sm"
                      disabled={reviewingId !== null}
                      onClick={() => void bulkReview("excuse_late")}
                    >
                      Excuse selected
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reviewingId !== null}
                      onClick={() => void bulkReview("keep_late")}
                    >
                      Keep late selected
                    </Button>
                  </>
                ) : null}
                {selectedApprovals.length > 0 && !canBulkRemote && !canBulkLate ? (
                  <span className="text-xs text-[var(--color-danger-text)]">
                    Select only one approval type for bulk actions.
                  </span>
                ) : null}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {pendingApprovals.map((record) => (
                  <div
                    key={record.id}
                    className={cn(
                      "rounded-lg border p-4 space-y-3 card-interactive",
                      selectedApprovalIds.has(record.id) && "ring-2 ring-[var(--color-primary)]/30",
                      record.status === "remote"
                        ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)]"
                        : "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <input
                          type="checkbox"
                          checked={selectedApprovalIds.has(record.id)}
                          onChange={() => toggleSelectedApproval(record.id)}
                          className="mt-1 h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary)]"
                          aria-label={`Select ${record.userName}`}
                        />
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[var(--color-foreground)]">
                            {record.userName}
                          </p>
                          <p className="text-xs text-[var(--color-muted-foreground)]">
                            {record.date} · {STATUS_LABEL[record.status] ?? record.status}
                          </p>
                          <p className="text-sm text-[var(--color-muted-foreground)]">
                            {record.note || record.lateReason || "No reason provided."}
                          </p>
                        </div>
                      </div>
                      <StatusBadge
                        label={record.status === "remote" ? "Remote" : "Late"}
                        tone={record.status === "remote" ? "info" : "caution"}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 pl-7">
                      {record.status === "remote" ? (
                        <>
                          <Button
                            size="sm"
                            disabled={reviewingId === record.id || reviewingId === "bulk"}
                            onClick={() => void handleReview(record.id, "approve_remote")}
                          >
                            Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={reviewingId === record.id || reviewingId === "bulk"}
                            onClick={() => void handleReview(record.id, "reject_remote")}
                          >
                            Reject
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            disabled={reviewingId === record.id || reviewingId === "bulk"}
                            onClick={() => void handleReview(record.id, "excuse_late")}
                          >
                            Excuse
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={reviewingId === record.id || reviewingId === "bulk"}
                            onClick={() => void handleReview(record.id, "keep_late")}
                          >
                            Keep late
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              title="No approvals pending"
              description="Late and remote review items will appear here."
            />
          )}
        </SectionCard>
      )}
    </PageContainer>
  );
}
