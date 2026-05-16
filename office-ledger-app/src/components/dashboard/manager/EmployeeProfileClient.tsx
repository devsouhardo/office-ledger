"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  Mail,
  MapPinned,
  Phone,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import {
  MANAGER_TRACKER_STATUS_LABELS,
  type EmployeeComplaintEntry,
  type EmployeeProfileResponse,
  type EmployeeWorkingHoursEntry,
} from "@/lib/manager-reporting";
import { PaginationControls, formatDateLabel, formatDateTimeLabel, formatTimeLabel, TrackerStatusBadge } from "@/components/dashboard/manager/manager-report-ui";

const EMPTY_RESPONSE: EmployeeProfileResponse = {
  employee: {
    userId: "",
    membershipId: "",
    role: "employee",
    status: "active",
    isSupermanager: false,
    employeeId: "",
    name: "",
    email: "",
    contactNumber: null,
    department: null,
    designation: null,
    joiningDate: null,
  },
  employment: {
    monthsSinceJoined: 0,
    daysSinceJoined: 0,
    totalAttendanceDays: 0,
    totalAssignedTasks: 0,
    totalComplaints: 0,
    totalMeetings: 0,
  },
  attendance: {
    counts: {
      present: 0,
      late: 0,
      remote: 0,
      on_leave: 0,
      absent: 0,
    },
    records: [],
  },
  workingHours: {
    totalMinutes: 0,
    averageMinutesPerCompletedDay: 0,
    completedDays: 0,
    mostRecentCheckIn: null,
    mostRecentCheckOut: null,
    history: [],
  },
  tasks: {
    total: 0,
    open: 0,
    done: 0,
    blocked: 0,
    records: [],
  },
  complaints: {
    total: 0,
    open: 0,
    resolved: 0,
    reviewing: 0,
    records: [],
  },
  meetings: {
    total: 0,
    records: [],
  },
};

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

function formatTenure(months?: number, days?: number) {
  const resolvedMonths = typeof months === "number" && Number.isFinite(months) ? months : 0;
  const resolvedDays = typeof days === "number" && Number.isFinite(days) ? days : 0;
  const monthLabel = `${resolvedMonths} month${resolvedMonths === 1 ? "" : "s"}`;
  const dayLabel = `${resolvedDays} day${resolvedDays === 1 ? "" : "s"}`;
  return `${monthLabel} ${dayLabel}`;
}

function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const totalItems = rows.length;
  const totalPages = totalItems > 0 ? Math.ceil(totalItems / pageSize) : 1;
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    totalItems,
    totalPages,
    page: safePage,
  };
}

function SummaryMetric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div className="rounded-[24px] border border-white/15 bg-white/10 px-4 py-4 backdrop-blur-md shadow-[0_18px_36px_-28px_rgba(17,34,69,0.28)]">
      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">{label}</p>
      <p className={`mt-2 font-display text-3xl tracking-[-0.05em] ${accent}`}>{value}</p>
    </div>
  );
}

function SectionMetric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-white/80 bg-white/80 px-4 py-3 shadow-[0_14px_26px_-24px_rgba(17,34,69,0.22)]">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-[-0.03em] text-slate-900">{value}</p>
    </div>
  );
}

function AttendanceHistoryTable({
  rows,
}: {
  rows: EmployeeProfileResponse["attendance"]["records"];
}) {
  if (rows.length === 0) {
    return <EmptyState title="No attendance records" description="Attendance entries will appear here once the employee starts checking in." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.22em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">Date</th>
            <th className="pb-3 pr-4 font-semibold">Status</th>
            <th className="pb-3 pr-4 font-semibold">Check in</th>
            <th className="pb-3 pr-4 font-semibold">Check out</th>
            <th className="pb-3 pr-4 font-semibold">Tracked time</th>
            <th className="pb-3 pr-4 font-semibold">Approval</th>
            <th className="pb-3 font-semibold">Note</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row) => (
            <tr key={row.attendanceId} className="align-top">
              <td className="py-4 pr-4 font-medium text-slate-900">{formatDateLabel(row.date)}</td>
              <td className="py-4 pr-4">
                <TrackerStatusBadge
                  status={row.status}
                  managerApproved={row.managerApproved}
                  approvalRequired={row.approvalRequired}
                />
              </td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkIn)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkOut)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">
                {row.trackedMinutes !== null ? formatMinutes(row.trackedMinutes) : "—"}
              </td>
              <td className="py-4 pr-4 text-slate-700">
                {row.approvalRequired ? (row.managerApproved ? "Approved" : "Pending") : "Not required"}
              </td>
              <td className="py-4 text-slate-700">
                {row.note || row.earlyLeaveReason ? (
                  <div className="space-y-1">
                    {row.note ? <p>{row.note}</p> : null}
                    {row.earlyLeaveReason ? (
                      <p className="text-xs text-amber-700">Early leave: {row.earlyLeaveReason}</p>
                    ) : null}
                  </div>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WorkingHoursTable({ rows }: { rows: EmployeeWorkingHoursEntry[] }) {
  if (rows.length === 0) {
    return <EmptyState title="No completed workday records" description="Tracked work hours appear when both check-in and check-out are recorded." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.22em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">Date</th>
            <th className="pb-3 pr-4 font-semibold">Check in</th>
            <th className="pb-3 pr-4 font-semibold">Check out</th>
            <th className="pb-3 font-semibold">Worked</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row) => (
            <tr key={row.attendanceId}>
              <td className="py-4 pr-4 font-medium text-slate-900">{formatDateLabel(row.date)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkIn)}</td>
              <td className="py-4 pr-4 font-medium text-slate-700">{formatTimeLabel(row.checkOut)}</td>
              <td className="py-4 font-medium text-slate-900">{formatMinutes(row.totalMinutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComplaintStatusBadge({ status }: { status: EmployeeComplaintEntry["status"] }) {
  const styles: Record<EmployeeComplaintEntry["status"], string> = {
    new: "bg-rose-100 text-rose-700",
    reviewing: "bg-amber-100 text-amber-800",
    resolved: "bg-emerald-100 text-emerald-800",
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] ${styles[status]}`}>
      {status}
    </span>
  );
}

function ComplaintsTable({ rows }: { rows: EmployeeComplaintEntry[] }) {
  if (rows.length === 0) {
    return <EmptyState title="No attributable complaints" description="Non-anonymous complaints linked to this employee will appear here." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200/70 text-[11px] uppercase tracking-[0.22em] text-slate-400">
          <tr>
            <th className="pb-3 pr-4 font-semibold">Issue</th>
            <th className="pb-3 pr-4 font-semibold">Category</th>
            <th className="pb-3 pr-4 font-semibold">Status</th>
            <th className="pb-3 font-semibold">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100/80">
          {rows.map((row) => (
            <tr key={row.complaintId} className="align-top">
              <td className="py-4 pr-4">
                <p className="font-medium text-slate-900">{row.title}</p>
                <p className="mt-1 text-xs text-slate-500">{row.description}</p>
              </td>
              <td className="py-4 pr-4 font-medium text-slate-700">{row.category.replace("_", " ")}</td>
              <td className="py-4 pr-4"><ComplaintStatusBadge status={row.status} /></td>
              <td className="py-4 font-medium text-slate-700">{formatDateTimeLabel(row.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function EmployeeProfileClient({ userId }: { userId: string }) {
  const { data: session } = useSession();
  const [response, setResponse] = useState<EmployeeProfileResponse>(EMPTY_RESPONSE);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [savingAction, setSavingAction] = useState("");
  const [editDraft, setEditDraft] = useState({ employeeId: "", department: "", designation: "", joiningDate: "" });
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendancePageSize, setAttendancePageSize] = useState(10);
  const [workingHoursPage, setWorkingHoursPage] = useState(1);
  const [workingHoursPageSize, setWorkingHoursPageSize] = useState(10);
  const [complaintsPage, setComplaintsPage] = useState(1);
  const [complaintsPageSize, setComplaintsPageSize] = useState(10);

  useEffect(() => {
    const controller = new AbortController();

    const loadEmployeeProfile = async () => {
      try {
        setLoading(true);
        setErrorText("");

        const apiResponse = await fetch(`/api/manager/employees/${userId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await apiResponse.json()) as Partial<EmployeeProfileResponse> & { error?: string };

        if (!apiResponse.ok) {
          throw new Error(data.error || "Failed to load employee profile.");
        }

        const normalized: EmployeeProfileResponse = {
          ...EMPTY_RESPONSE,
          ...data,
          employee: { ...EMPTY_RESPONSE.employee, ...(data.employee ?? {}) },
          employment: { ...EMPTY_RESPONSE.employment, ...(data.employment ?? {}) },
          attendance: {
            counts: { ...EMPTY_RESPONSE.attendance.counts, ...(data.attendance?.counts ?? {}) },
            records: data.attendance?.records ?? [],
          },
          workingHours: { ...EMPTY_RESPONSE.workingHours, ...(data.workingHours ?? {}) },
          tasks: { ...EMPTY_RESPONSE.tasks, ...(data.tasks ?? {}) },
          complaints: { ...EMPTY_RESPONSE.complaints, ...(data.complaints ?? {}) },
          meetings: { ...EMPTY_RESPONSE.meetings, ...(data.meetings ?? {}) },
        };

        setResponse(normalized);
        setEditDraft({
          employeeId: normalized.employee.employeeId === "—" ? "" : normalized.employee.employeeId || "",
          department: normalized.employee.department || "",
          designation: normalized.employee.designation || "",
          joiningDate: normalized.employee.joiningDate ? normalized.employee.joiningDate.slice(0, 10) : "",
        });
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setErrorText(error instanceof Error ? error.message : "Failed to load employee profile.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadEmployeeProfile();

    return () => controller.abort();
  }, [refreshKey, userId]);

  const isOwner = Boolean(session?.user?.isSupermanager || session?.user?.systemRole === "superadmin");
  const membershipId = response.employee.membershipId ?? userId;
  const targetRole = response.employee.role ?? "employee";
  const targetStatus = response.employee.status ?? "active";
  const targetIsOwner = Boolean(response.employee.isSupermanager);

  const paginatedAttendance = useMemo(
    () => paginateRows(response.attendance.records, attendancePage, attendancePageSize),
    [response.attendance.records, attendancePage, attendancePageSize],
  );
  const paginatedWorkingHours = useMemo(
    () => paginateRows(response.workingHours.history, workingHoursPage, workingHoursPageSize),
    [response.workingHours.history, workingHoursPage, workingHoursPageSize],
  );
  const paginatedComplaints = useMemo(
    () => paginateRows(response.complaints.records, complaintsPage, complaintsPageSize),
    [response.complaints.records, complaintsPage, complaintsPageSize],
  );

  const handleMembershipAction = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!membershipId) return;
    setSavingAction(action);
    setErrorText("");
    try {
      const apiResponse = await fetch(`/api/memberships/${membershipId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await apiResponse.json();
      if (!apiResponse.ok) throw new Error(data.error || "Failed to update member.");
      setEditMode(false);
      setRefreshKey((current) => current + 1);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to update member.");
    } finally {
      setSavingAction("");
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-8">
      <PageHeader
        eyebrow="Manager reporting"
        title={loading ? "Employee profile" : response.employee.name || "Employee profile"}
        description="A manager-facing employee record covering identity, tenure, attendance, work hours, and issues."
        actions={
          <>
            <Link href="/employees" className="cta-secondary px-5 py-3">
              <ArrowLeft className="h-4 w-4" />
              Back to Employees
            </Link>
            <button type="button" className="cta-secondary px-5 py-3" onClick={() => setRefreshKey((current) => current + 1)}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </>
        }
      />

      {errorText ? (
        <div className="rounded-[28px] border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-semibold text-rose-700">
          {errorText}
        </div>
      ) : null}

      <SectionCard
        title="Member management"
        description="Company-side employee information is controlled here. Personal account details remain editable only from the user profile."
        className="bg-[linear-gradient(145deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.94)_100%)]"
      >
        {editMode ? (
          <div className="grid gap-3 md:grid-cols-4">
            <label className="input-shell"><span className="input-label">Employee ID</span><input className="input-control" value={editDraft.employeeId} onChange={(event) => setEditDraft((current) => ({ ...current, employeeId: event.target.value }))} /></label>
            <label className="input-shell"><span className="input-label">Department</span><input className="input-control" value={editDraft.department} onChange={(event) => setEditDraft((current) => ({ ...current, department: event.target.value }))} /></label>
            <label className="input-shell"><span className="input-label">Designation</span><input className="input-control" value={editDraft.designation} onChange={(event) => setEditDraft((current) => ({ ...current, designation: event.target.value }))} /></label>
            <label className="input-shell"><span className="input-label">Joining date</span><input className="input-control" type="date" value={editDraft.joiningDate} onChange={(event) => setEditDraft((current) => ({ ...current, joiningDate: event.target.value }))} /></label>
            <div className="md:col-span-4 flex flex-wrap justify-end gap-2">
              <button className="cta-secondary py-2 text-sm" type="button" onClick={() => setEditMode(false)}>Cancel</button>
              <button className="cta-primary py-2 text-sm" type="button" disabled={savingAction === "edit"} onClick={() => void handleMembershipAction("edit", editDraft)}>{savingAction === "edit" ? "Saving..." : "Save details"}</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600">
              <p><span className="font-semibold text-slate-900">Role:</span> {targetIsOwner ? "Organization owner" : targetRole === "manager" ? "Manager" : "Employee"}</p>
              <p><span className="font-semibold text-slate-900">Status:</span> {targetStatus}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {targetStatus === "active" ? <button className="cta-secondary py-2 text-sm" type="button" onClick={() => setEditMode(true)}>Edit company details</button> : null}
              {isOwner && targetStatus === "active" && targetRole === "employee" ? <button className="cta-primary py-2 text-sm" type="button" disabled={savingAction === "promote"} onClick={() => void handleMembershipAction("promote")}>Promote to Manager</button> : null}
              {isOwner && targetStatus === "active" && targetRole === "manager" && !targetIsOwner ? <button className="cta-primary py-2 text-sm" type="button" disabled={savingAction === "grant_owner"} onClick={() => void handleMembershipAction("grant_owner")}>Grant owner access</button> : null}
              {isOwner && targetStatus === "active" && targetRole === "manager" && targetIsOwner ? <button className="cta-secondary py-2 text-sm" type="button" disabled={savingAction === "revoke_owner"} onClick={() => void handleMembershipAction("revoke_owner")}>Revoke owner access</button> : null}
              {isOwner && targetStatus === "active" && targetRole === "manager" ? <button className="cta-secondary py-2 text-sm" type="button" disabled={savingAction === "demote"} onClick={() => void handleMembershipAction("demote")}>Demote to Employee</button> : null}
              {isOwner && targetStatus === "active" ? <button className="rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700" type="button" disabled={savingAction === "deactivate"} onClick={() => void handleMembershipAction("deactivate")}>Deactivate</button> : null}
            </div>
          </div>
        )}
      </SectionCard>

      <section className="overflow-hidden rounded-[34px] border border-[#c4bddb] bg-[linear-gradient(135deg,rgba(17,17,34,0.96)_0%,rgba(50,52,103,0.96)_38%,rgba(12,130,138,0.86)_100%)] p-6 text-white shadow-[0_30px_80px_-34px_rgba(17,17,34,0.7)] sm:p-7">
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <div className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[22px] border border-white/15 bg-white/10 backdrop-blur-md">
                  <UserRound className="h-6 w-6" />
                </span>
                <div className="min-w-0 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-100/70">
                    {response.employee.employeeId || "Employee record"}
                  </p>
                  <h1 className="font-display text-3xl tracking-[-0.05em] sm:text-4xl">
                    {response.employee.name || "Loading employee"}
                  </h1>
                  <div className="flex flex-wrap gap-2 text-xs text-cyan-50/78">
                    <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1">{response.employee.designation ?? "No designation"}</span>
                    <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1">{response.employee.department ?? "No department"}</span>
                  </div>
                </div>
              </div>

            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Contact</p>
                <div className="mt-3 space-y-2 text-sm text-cyan-50/90">
                  <p className="flex items-center gap-2"><Mail className="h-4 w-4" />{response.employee.email || "—"}</p>
                  <p className="flex items-center gap-2"><Phone className="h-4 w-4" />{response.employee.contactNumber ?? "No phone number"}</p>
                </div>
              </div>
              <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Employment</p>
                <div className="mt-3 space-y-2 text-sm text-cyan-50/90">
                  <p className="flex items-center gap-2"><CalendarClock className="h-4 w-4" />Joined {formatDateLabel(response.employee.joiningDate)}</p>
                  <p className="flex items-center gap-2"><MapPinned className="h-4 w-4" />{formatTenure(response.employment.monthsSinceJoined, response.employment.daysSinceJoined)} with the company</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryMetric label="Attendance days" value={String(response.employment.totalAttendanceDays)} accent="text-cyan-50" />
            <SummaryMetric label="Worked hours" value={formatMinutes(response.workingHours.totalMinutes)} accent="text-white" />
            <SummaryMetric label="Completed days" value={String(response.workingHours.completedDays)} accent="text-cyan-50" />
            <SummaryMetric label="Issues" value={String(response.employment.totalComplaints)} accent="text-white" />
          </div>
        </div>
      </section>

      <SectionCard
        title="Employment summary"
        description="Core employment, attendance, work, and issue totals for this employee."
        className="bg-[linear-gradient(145deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.94)_100%)]"
      >
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
          <SectionMetric
            label="Tenure"
            value={formatTenure(response.employment.monthsSinceJoined, response.employment.daysSinceJoined)}
          />
          <SectionMetric label="Attendance days" value={String(response.employment.totalAttendanceDays)} />
          <SectionMetric label="Complaints" value={String(response.employment.totalComplaints)} />
          <SectionMetric label="Completed days" value={String(response.workingHours.completedDays)} />
        </div>
      </SectionCard>

      <SectionCard
        title="Working hours"
        description="Tracked work time from completed attendance records with both check-in and check-out."
        className="bg-[linear-gradient(145deg,rgba(234,247,251,0.98)_0%,rgba(232,252,253,0.94)_100%)]"
      >
        <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <SectionMetric label="Total worked" value={formatMinutes(response.workingHours.totalMinutes)} />
          <SectionMetric label="Average per day" value={formatMinutes(response.workingHours.averageMinutesPerCompletedDay)} />
          <SectionMetric label="Most recent check in" value={formatDateTimeLabel(response.workingHours.mostRecentCheckIn)} />
          <SectionMetric label="Most recent check out" value={formatDateTimeLabel(response.workingHours.mostRecentCheckOut)} />
        </div>
        <div className="space-y-5">
          <WorkingHoursTable rows={paginatedWorkingHours.rows} />
          <PaginationControls
            page={paginatedWorkingHours.page}
            pageSize={workingHoursPageSize}
            totalItems={paginatedWorkingHours.totalItems}
            totalPages={paginatedWorkingHours.totalPages}
            busy={loading}
            onPageChange={setWorkingHoursPage}
            onPageSizeChange={(nextSize) => {
              setWorkingHoursPageSize(nextSize);
              setWorkingHoursPage(1);
            }}
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Attendance record"
        description="Full attendance history with approval state, notes, and tracked time where available."
        className="bg-[linear-gradient(145deg,rgba(240,239,246,0.98)_0%,rgba(255,247,229,0.94)_100%)]"
      >
        <div className="mb-5 grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Object.entries(response.attendance.counts).map(([status, count]) => (
            <div key={status} className="rounded-2xl border border-white/80 bg-white/82 px-4 py-3 shadow-[0_14px_26px_-24px_rgba(17,34,69,0.2)]">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                {MANAGER_TRACKER_STATUS_LABELS[status as keyof typeof MANAGER_TRACKER_STATUS_LABELS]}
              </p>
              <p className="mt-1 text-lg font-semibold tracking-[-0.03em] text-slate-900">{count}</p>
            </div>
          ))}
        </div>
        <div className="space-y-5">
          <AttendanceHistoryTable rows={paginatedAttendance.rows} />
          <PaginationControls
            page={paginatedAttendance.page}
            pageSize={attendancePageSize}
            totalItems={paginatedAttendance.totalItems}
            totalPages={paginatedAttendance.totalPages}
            busy={loading}
            onPageChange={setAttendancePage}
            onPageSizeChange={(nextSize) => {
              setAttendancePageSize(nextSize);
              setAttendancePage(1);
            }}
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Complaint record"
        description="Non-anonymous complaints attributable to this employee."
        className="bg-[linear-gradient(145deg,rgba(255,247,229,0.98)_0%,rgba(240,239,246,0.94)_100%)]"
      >
        <div className="mb-5 grid gap-3 md:grid-cols-4">
          <SectionMetric label="Total issues" value={String(response.complaints.total)} />
          <SectionMetric label="Open" value={String(response.complaints.open)} />
          <SectionMetric label="Reviewing" value={String(response.complaints.reviewing)} />
          <SectionMetric label="Resolved" value={String(response.complaints.resolved)} />
        </div>
        <div className="space-y-5">
          <ComplaintsTable rows={paginatedComplaints.rows} />
          <PaginationControls
            page={paginatedComplaints.page}
            pageSize={complaintsPageSize}
            totalItems={paginatedComplaints.totalItems}
            totalPages={paginatedComplaints.totalPages}
            busy={loading}
            onPageChange={setComplaintsPage}
            onPageSizeChange={(nextSize) => {
              setComplaintsPageSize(nextSize);
              setComplaintsPage(1);
            }}
          />
        </div>
      </SectionCard>

      {!loading && !errorText && !response.employee.userId ? (
        <EmptyState title="Employee not found" description="The requested employee record could not be loaded for this workspace." />
      ) : null}

      {loading ? (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="skeleton h-32 w-full rounded-[28px]" />
          ))}
        </section>
      ) : null}
    </div>
  );
}
