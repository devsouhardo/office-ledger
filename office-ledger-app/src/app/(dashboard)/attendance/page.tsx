"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import {
  getCurrentMinutesInTimezone,
  isPastLateThreshold,
  isWithinOfficeHours,
  shouldRequireAttendanceReason,
  toMinutes,
} from "@/lib/workspace-policy";
import { useWorkspaceStore, type AttendanceRecord, type AttendanceStatus, type LeaveType } from "@/lib/workspace-store";

const STATUS_BADGE: Record<string, string> = {
  present: "bg-emerald-100 text-emerald-800",
  late: "bg-amber-100 text-amber-800",
  absent: "bg-rose-100 text-rose-800",
  remote: "bg-blue-100 text-blue-800",
  on_leave: "bg-slate-100 text-slate-800",
};

const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  remote: "Remote",
  on_leave: "On leave",
};

const CHECK_IN_OPTIONS: { status: AttendanceStatus; label: string; emoji: string; style: string }[] = [
  { status: "present", label: "Present", emoji: "✅", style: "bg-emerald-600 text-white hover:bg-emerald-700" },
  { status: "late", label: "Late", emoji: "⚠️", style: "border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100" },
  { status: "remote", label: "Remote", emoji: "🏠", style: "border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100" },
  { status: "on_leave", label: "On Leave", emoji: "🏖️", style: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" },
];
const LEAVE_TYPE_OPTIONS: { value: LeaveType; label: string }[] = [
  { value: "paid", label: "Paid leave" },
  { value: "sick", label: "Sick leave" },
  { value: "casual", label: "Casual leave" },
  { value: "unpaid", label: "Unpaid leave" },
];

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}

function calcDuration(checkIn: string, checkOut: string) {
  const diffMs = new Date(checkOut).getTime() - new Date(checkIn).getTime();
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

export default function AttendancePage() {
  const { data: session } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();

  // Check-in state
  const [busy, setBusy] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus | null>(null);
  const [reason, setReason] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveType>("paid");

  // Check-out state
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [earlyLeaveReason, setEarlyLeaveReason] = useState("");

  // Use the workspace timezone for date filtering so it matches what the server stores
  const today = snapshot.office.timezone
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: snapshot.office.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date())
    : new Date().toISOString().split("T")[0];
  const records = snapshot.attendance;
  const todayRecords = records.filter((r) => r.date === today);
  const pastRecords = records.filter((r) => r.date !== today);

  const currentUserId = session?.user?.id ?? "";
  const isEmployee = session?.user?.role === "employee";
  const isManager = session?.user?.role === "manager" || session?.user?.role === "superadmin";

  // Today's record for the current user
  const myTodayRecord = todayRecords.find((r) => r.userId === currentUserId) ?? null;
  const hasCheckedIn = Boolean(myTodayRecord);
  const hasCheckedOut = Boolean(myTodayRecord?.checkOut);

  const requiresReason =
    selectedStatus !== null &&
    shouldRequireAttendanceReason(
      session?.user?.role,
      selectedStatus,
      snapshot.settings.requireManagerApproval,
    );

  const pendingApprovals = records.filter(
    (r) => !r.managerApproved && (r.status === "late" || r.status === "remote"),
  );

  const earlyLeaveRecords = todayRecords.filter((r) => r.isEarlyLeave === true);

  const officeTimeLabel = `${snapshot.settings.officeStartTime} – ${snapshot.settings.officeEndTime}`;

  const withinOfficeHours = isEmployee
    ? isWithinOfficeHours(
        getCurrentMinutesInTimezone(snapshot.office.timezone),
        snapshot.settings.officeStartTime,
        snapshot.settings.officeEndTime,
      )
    : true;

  const presentLocked = isEmployee
    ? isPastLateThreshold(
        getCurrentMinutesInTimezone(snapshot.office.timezone),
        snapshot.settings.officeStartTime,
        snapshot.settings.officeEndTime,
        snapshot.settings.lateThresholdMinutes,
      )
    : false;

  // Detect if current checkout would be early leave
  const currentMinutes = getCurrentMinutesInTimezone(snapshot.office.timezone);
  const officeEndMinutes = toMinutes(snapshot.settings.officeEndTime);
  const isCurrentlyEarlyLeave = currentMinutes < officeEndMinutes;

  useEffect(() => {
    let cancelled = false;

    const loadAttendance = async () => {
      try {
        const response = await fetch("/api/attendance", { cache: "no-store" });
        if (!response.ok) return;

        const data = await response.json();
        if (cancelled || !Array.isArray(data.attendance)) return;

        setSnapshot((current) => ({
          ...current,
          attendance: data.attendance as AttendanceRecord[],
        }));
      } catch {
        return;
      }
    };

    void loadAttendance();
    return () => { cancelled = true; };
  }, [setSnapshot]);

  const handleCheckIn = async () => {
    if (!selectedStatus) {
      setErrorText("Select an attendance status first.");
      return;
    }
    if (requiresReason && !reason.trim()) {
      setErrorText("A reason is required when an employee checks in as late or remote.");
      return;
    }
    if (selectedStatus === "present" && presentLocked) {
      setErrorText(
        `Present check-in is unavailable after the ${snapshot.settings.lateThresholdMinutes}-minute late threshold. Use Late instead.`,
      );
      return;
    }
    if (!withinOfficeHours) {
      setErrorText(`Attendance can only be submitted during office hours: ${officeTimeLabel}.`);
      return;
    }

    setBusy(true);
    setErrorText("");

    const existing = records.find((r) => r.date === today && r.userId === currentUserId);
    if (existing) {
      setErrorText("Today already has a check-in for this user.");
      setBusy(false);
      return;
    }

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: selectedStatus,
          note: reason.trim() || undefined,
          leaveType: selectedStatus === "on_leave" ? leaveType : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to check in.");
        return;
      }

      setSnapshot((current) => ({
        ...current,
        attendance: [data.attendance as AttendanceRecord, ...current.attendance],
      }));
      setSelectedStatus(null);
      setReason("");
      setLeaveType("paid");
    } catch {
      setErrorText("Failed to check in.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    if (isCurrentlyEarlyLeave && !earlyLeaveReason.trim()) {
      setCheckoutError("Please provide a reason for leaving early.");
      return;
    }

    setCheckoutBusy(true);
    setCheckoutError("");

    try {
      const response = await fetch("/api/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          earlyLeaveReason: isCurrentlyEarlyLeave ? earlyLeaveReason.trim() : undefined,
        }),
      });

      let data: { attendance?: AttendanceRecord; error?: string } = {};
      try {
        data = await response.json();
      } catch {
        setCheckoutError("Server returned an unexpected response. Please restart the dev server and try again.");
        return;
      }

      if (!response.ok) {
        setCheckoutError(data.error || "Failed to check out.");
        return;
      }

      setSnapshot((current) => ({
        ...current,
        attendance: current.attendance.map((r) =>
          r.userId === currentUserId && r.date === today
            ? (data.attendance as AttendanceRecord)
            : r,
        ),
      }));
      setEarlyLeaveReason("");
    } catch {
      setCheckoutError("Failed to check out.");
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleApprove = async (attendanceId: string) => {
    setApprovingId(attendanceId);
    setErrorText("");

    try {
      const response = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attendanceId }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to approve attendance.");
        return;
      }

      setSnapshot((current) => ({
        ...current,
        attendance: current.attendance.map((r) =>
          r.id === attendanceId ? (data.attendance as AttendanceRecord) : r,
        ),
      }));
    } catch {
      setErrorText("Failed to approve attendance.");
    } finally {
      setApprovingId(null);
    }
  };

  const presentCount = todayRecords.filter((r) => r.status === "present").length;
  const lateCount = todayRecords.filter((r) => r.status === "late").length;
  const remoteCount = todayRecords.filter((r) => r.status === "remote").length;
  const checkedOutCount = todayRecords.filter((r) => Boolean(r.checkOut)).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        eyebrow="Attendance"
        title="Track today's workforce presence"
        description={`Live attendance for ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}.`}
      />

      {/* Summary chips */}
      <div className="flex flex-wrap gap-3">
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm">
          <span className="flex h-5 items-center justify-center rounded-full bg-emerald-100 px-2 text-xs font-bold text-emerald-800">{presentCount}</span>
          <span className="text-sm font-semibold text-slate-700">Present</span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm">
          <span className="flex h-5 items-center justify-center rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-800">{lateCount}</span>
          <span className="text-sm font-semibold text-slate-700">Late</span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm">
          <span className="flex h-5 items-center justify-center rounded-full bg-blue-100 px-2 text-xs font-bold text-blue-800">{remoteCount}</span>
          <span className="text-sm font-semibold text-slate-700">Remote</span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm">
          <span className="flex h-5 items-center justify-center rounded-full bg-slate-100 px-2 text-xs font-bold text-slate-600">{checkedOutCount}</span>
          <span className="text-sm font-semibold text-slate-700">Checked out</span>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* ── Left panel: Check-in OR Check-out ── */}
        <div className="md:col-span-1 h-fit space-y-4">

          {/* CHECK-IN PANEL — shown when the user hasn't checked in yet */}
          {!hasCheckedIn && (
            <SectionCard title="Check in" description="Duplicate same-day check-ins are blocked.">
              {!withinOfficeHours && isEmployee ? (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-700">
                  Attendance is available only during office hours: {officeTimeLabel}.
                </div>
              ) : null}
              {withinOfficeHours && presentLocked && isEmployee ? (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-700">
                  The {snapshot.settings.lateThresholdMinutes}-min late threshold has passed. Check in as Late.
                </div>
              ) : null}

              <div className="flex flex-col gap-3">
                {CHECK_IN_OPTIONS.map((option) => (
                  <button
                    key={option.status}
                    type="button"
                    className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-all shadow-sm ${
                      selectedStatus === option.status ? "ring-2 ring-slate-950 ring-offset-2" : ""
                    } ${option.style} ${busy || (presentLocked && option.status === "present") ? "opacity-50 cursor-not-allowed" : ""}`}
                    onClick={() => {
                      setSelectedStatus(option.status);
                      setErrorText("");
                      if (option.status !== "on_leave") {
                        setLeaveType("paid");
                      }
                    }}
                    disabled={busy || !withinOfficeHours || (presentLocked && option.status === "present")}
                  >
                    <span className="text-lg">{option.emoji}</span>
                    {option.label}
                  </button>
                ))}
              </div>

              {selectedStatus ? (
                <div className="mt-4 space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-600">
                    Selected: {STATUS_LABEL[selectedStatus]}
                  </div>
                  {selectedStatus === "on_leave" ? (
                    <label className="input-shell">
                      <span className="input-label">Leave type</span>
                      <select
                        className="input-control"
                        value={leaveType}
                        onChange={(event) => setLeaveType(event.target.value as LeaveType)}
                      >
                        {LEAVE_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {requiresReason || selectedStatus === "on_leave" ? (
                    <div className="input-shell">
                      <label className="input-label">{selectedStatus === "on_leave" ? "Leave note" : "Reason"}</label>
                      <textarea
                        className="input-control min-h-24 resize-y"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={
                          selectedStatus === "late"
                            ? "Why are you late today?"
                            : selectedStatus === "remote"
                              ? "Why are you working remotely today?"
                              : "Add any leave details or approval note."
                        }
                      />
                    </div>
                  ) : null}
                  <button type="button" className="cta-primary w-full" onClick={handleCheckIn} disabled={busy || !withinOfficeHours}>
                    {busy ? "Submitting..." : "Submit attendance"}
                  </button>
                </div>
              ) : null}

              {errorText ? (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">{errorText}</div>
              ) : null}
            </SectionCard>
          )}

          {/* CHECKED IN — waiting for check-out */}
          {hasCheckedIn && !hasCheckedOut && myTodayRecord && (
            <SectionCard
              title="Check out"
              description="You are currently in the office."
            >
              {/* Status pill */}
              <div className="mb-5 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white text-lg">✓</div>
                <div>
                  <p className="text-sm font-bold text-emerald-900">Checked in</p>
                  <p className="text-xs text-emerald-700">
                    {myTodayRecord.checkIn ? formatTime(myTodayRecord.checkIn) : "—"} · {STATUS_LABEL[myTodayRecord.status]}
                  </p>
                </div>
              </div>

              {/* Early leave warning */}
              {isCurrentlyEarlyLeave ? (
                <div className="mb-4 rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs font-semibold text-orange-700">
                  ⚠️ Leaving before {snapshot.settings.officeEndTime} is considered an <strong>early leave</strong>. A reason is required.
                </div>
              ) : null}

              {isCurrentlyEarlyLeave ? (
                <div className="mb-4 input-shell">
                  <label className="input-label">Early leave reason <span className="text-rose-500">*</span></label>
                  <textarea
                    className="input-control min-h-24 resize-y"
                    value={earlyLeaveReason}
                    onChange={(e) => setEarlyLeaveReason(e.target.value)}
                    placeholder="Describe why you need to leave early today…"
                  />
                </div>
              ) : null}

              <button
                type="button"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleCheckOut}
                disabled={checkoutBusy}
              >
                {checkoutBusy
                  ? "Checking out…"
                  : isCurrentlyEarlyLeave
                  ? "🚪 Request Early Leave"
                  : "🚪 Check Out"}
              </button>

              {checkoutError ? (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">{checkoutError}</div>
              ) : null}
            </SectionCard>
          )}

          {/* CHECKED OUT */}
          {hasCheckedIn && hasCheckedOut && myTodayRecord && (
            <SectionCard title="Attendance recorded" description="Your attendance is complete for today.">
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-slate-700 text-white text-lg">✓</div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">Checked out</p>
                    <p className="text-xs text-slate-600">
                      In: {myTodayRecord.checkIn ? formatTime(myTodayRecord.checkIn) : "—"} · Out: {myTodayRecord.checkOut ? formatTime(myTodayRecord.checkOut) : "—"}
                    </p>
                    {myTodayRecord.checkIn && myTodayRecord.checkOut ? (
                      <p className="text-xs font-semibold text-slate-500 mt-0.5">
                        Duration: {calcDuration(myTodayRecord.checkIn, myTodayRecord.checkOut)}
                      </p>
                    ) : null}
                  </div>
                </div>
                {myTodayRecord.isEarlyLeave ? (
                  <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-700">
                    <span className="font-bold">Early leave</span> — {myTodayRecord.earlyLeaveReason ?? "No reason provided."}
                  </div>
                ) : null}
              </div>
            </SectionCard>
          )}
        </div>

        {/* ── Right panel: Today's log ── */}
        <SectionCard title="Today's log" description={`${todayRecords.length} records`} className="md:col-span-2 overflow-hidden">
          {todayRecords.length === 0 ? (
            <EmptyState title="No check-ins yet" description="Use the check-in actions to create the first attendance record for today." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="pb-3 font-semibold">Employee</th>
                    <th className="pb-3 font-semibold">Status</th>
                    <th className="pb-3 font-semibold">In</th>
                    <th className="pb-3 font-semibold">Out</th>
                    <th className="pb-3 font-semibold">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {todayRecords.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 font-semibold text-slate-800">{record.userName}</td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1">
                          <span className={`inline-flex items-center rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${STATUS_BADGE[record.status]}`}>
                            {STATUS_LABEL[record.status]}
                          </span>
                          {record.status === "on_leave" && record.leaveType ? (
                            <span className="inline-flex items-center rounded-md bg-slate-200 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                              {record.leaveType.replace("_", " ")}
                            </span>
                          ) : null}
                          {record.isEarlyLeave ? (
                            <span className="inline-flex items-center rounded-md bg-orange-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-orange-700">
                              Early leave
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 text-slate-500 font-medium">
                        {record.checkIn ? formatTime(record.checkIn) : "—"}
                      </td>
                      <td className="py-3 text-slate-500 font-medium">
                        {record.checkOut ? formatTime(record.checkOut) : <span className="text-amber-500 font-semibold">Pending</span>}
                      </td>
                      <td className="py-3 text-xs font-semibold">
                        {record.managerApproved ? <span className="text-emerald-600">Approved</span> : <span className="text-slate-400">Pending</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>

      {/* ── Manager: Early Leave Requests ── */}
      {isManager && earlyLeaveRecords.length > 0 ? (
        <SectionCard
          title="Early leave today"
          description={`${earlyLeaveRecords.length} employee${earlyLeaveRecords.length !== 1 ? "s" : ""} left early today`}
        >
          <div className="space-y-4">
            {earlyLeaveRecords.map((record) => (
              <div key={record.id} className="rounded-2xl border border-orange-200 bg-orange-50/40 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{record.userName}</p>
                      <span className={`inline-flex items-center rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${STATUS_BADGE[record.status]}`}>
                        {STATUS_LABEL[record.status]}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-orange-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-orange-700">
                        Early Leave
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      In: {record.checkIn ? formatTime(record.checkIn) : "—"} · Out: {record.checkOut ? formatTime(record.checkOut) : "—"}
                      {record.checkIn && record.checkOut ? ` · ${calcDuration(record.checkIn, record.checkOut)} worked` : ""}
                    </p>
                    <p className="text-sm text-slate-700">
                      <span className="font-semibold">Reason:</span> {record.earlyLeaveReason ?? "No reason provided."}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ── Manager: Pending Approvals ── */}
      {isManager ? (
        <SectionCard title="Pending approvals" description={`${pendingApprovals.length} late or remote requests need approval`}>
          {pendingApprovals.length === 0 ? (
            <EmptyState title="No approvals pending" description="Late and remote employee check-ins that need approval will appear here." />
          ) : (
            <div className="space-y-4">
              {pendingApprovals.map((record) => (
                <div key={record.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-slate-900">{record.userName}</p>
                        <span className={`inline-flex items-center rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${STATUS_BADGE[record.status]}`}>
                          {STATUS_LABEL[record.status]}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-700">
                          Pending
                        </span>
                      </div>
                      <p className="text-sm text-slate-600">
                        {record.date} {record.checkIn ? `at ${formatTime(record.checkIn)}` : ""}
                      </p>
                      <p className="text-sm text-slate-700">{record.note ?? "No reason provided."}</p>
                    </div>
                    <button
                      type="button"
                      className="cta-primary"
                      disabled={approvingId === record.id}
                      onClick={() => handleApprove(record.id)}
                    >
                      {approvingId === record.id ? "Approving..." : "Approve"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      ) : null}

      {/* ── Attendance History ── */}
      <SectionCard title="Attendance history" description={`${pastRecords.length} previous records`} className="overflow-hidden">
        {pastRecords.length === 0 ? (
          <EmptyState title="No attendance history" description="Once multiple days are recorded, they will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="border-b border-slate-100 bg-slate-50/50 text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">In</th>
                  <th className="px-4 py-3 font-semibold">Out</th>
                  <th className="px-4 py-3 font-semibold">Duration</th>
                  <th className="px-4 py-3 font-semibold text-right">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pastRecords.slice(0, 30).map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-4 font-semibold text-slate-700 whitespace-nowrap">{record.date}</td>
                    <td className="px-4 py-4 font-medium">{record.userName}</td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-1">
                        <span className={`inline-flex items-center rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${STATUS_BADGE[record.status]}`}>
                          {STATUS_LABEL[record.status]}
                        </span>
                        {record.isEarlyLeave ? (
                          <span className="inline-flex items-center rounded-md bg-orange-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-orange-700">
                            Early Leave
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                      {record.checkIn ? formatTime(record.checkIn) : "—"}
                    </td>
                    <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                      {record.checkOut ? formatTime(record.checkOut) : "—"}
                    </td>
                    <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                      {record.checkIn && record.checkOut ? calcDuration(record.checkIn, record.checkOut) : "—"}
                    </td>
                    <td className="px-4 py-4 text-right text-xs font-semibold">
                      {record.managerApproved ? <span className="text-emerald-600">Approved</span> : <span className="text-slate-400">Pending</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
