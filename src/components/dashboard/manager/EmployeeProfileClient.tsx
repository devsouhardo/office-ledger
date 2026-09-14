"use client";

import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  Clock,
  Mail,
  MapPinned,
  Phone,
  RefreshCw,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  EmptyState,
  PageContainer,
  PageHeader,
  PageLoadingSkeleton,
  SectionCard,
  StatCard,
} from "@/components/app/ui";
import {
  formatDateLabel,
  formatDateTimeLabel,
  formatTimeLabel,
  PaginationControls,
  TrackerStatusBadge,
} from "@/components/dashboard/manager/manager-report-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  dateOnlyInputValue,
  type EmployeeComplaintEntry,
  type EmployeeProfileResponse,
  type EmployeeWorkingHoursEntry,
  MANAGER_TRACKER_STATUS_LABELS,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";

const BLOOD_GROUP_OPTIONS = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const EMPTY_RESPONSE: EmployeeProfileResponse = {
  officeTimezone: "UTC",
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
    address: null,
    bloodGroup: null,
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
  attendance: { counts: { present: 0, late: 0, remote: 0, on_leave: 0, absent: 0 }, records: [] },
  workingHours: {
    totalMinutes: 0,
    averageMinutesPerCompletedDay: 0,
    completedDays: 0,
    mostRecentCheckIn: null,
    mostRecentCheckOut: null,
    history: [],
  },
  tasks: { total: 0, open: 0, done: 0, blocked: 0, records: [] },
  complaints: { total: 0, open: 0, resolved: 0, reviewing: 0, records: [] },
  meetings: { total: 0, records: [] },
};

function formatMinutes(totalMinutes: number) {
  const h = Math.floor(totalMinutes / 60);
  return `${h}h ${totalMinutes % 60}m`;
}
function formatTenure(months?: number, days?: number) {
  const m = typeof months === "number" && Number.isFinite(months) ? months : 0;
  const d = typeof days === "number" && Number.isFinite(days) ? days : 0;
  return `${m} month${m === 1 ? "" : "s"} ${d} day${d === 1 ? "" : "s"}`;
}
function paginateRows<T>(rows: T[], page: number, pageSize: number) {
  const totalItems = rows.length;
  const totalPages = totalItems > 0 ? Math.ceil(totalItems / pageSize) : 1;
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    rows: rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    totalItems,
    totalPages,
    page: safePage,
  };
}

function SectionMetric({
  label,
  value,
  active = false,
  onClick,
}: {
  label: string;
  value: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-[var(--color-foreground)]">{value}</p>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        aria-label={`Show ${label.toLowerCase()} attendance records`}
        className={cn(
          "card-interactive w-full rounded-lg border bg-[var(--color-muted)]/30 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2",
          active
            ? "border-[var(--color-primary)] bg-[var(--color-primary-muted)] ring-1 ring-[var(--color-primary-border)]"
            : "border-[var(--color-border)] hover:border-[var(--color-primary-border)]",
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
      {content}
    </div>
  );
}

const thClass =
  "py-3 pr-4 align-middle text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]";
const tdClass = "py-3.5 pr-4 text-[var(--color-muted-foreground)]";
const tdBoldClass = "py-3.5 pr-4 font-medium text-[var(--color-foreground)]";

function AttendanceHistoryTable({
  rows,
  timeZone,
  filterLabel,
}: {
  rows: EmployeeProfileResponse["attendance"]["records"];
  timeZone: string;
  filterLabel?: string;
}) {
  if (rows.length === 0)
    return (
      <EmptyState
        title={filterLabel ? `No ${filterLabel.toLowerCase()} records` : "No attendance records"}
        description={
          filterLabel
            ? `This employee has no ${filterLabel.toLowerCase()} attendance records in the displayed 90-day period.`
            : "Attendance entries will appear here once the employee starts checking in."
        }
      />
    );
  return (
    <div className="data-table-frame">
      <div className="data-table-scroll">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--color-border)]">
            <tr>
              {["Date", "Status", "Check in", "Check out", "Tracked time", "Approval", "Note"].map(
                (h) => (
                  <th key={h} className={thClass}>
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map((row) => (
              <tr key={row.attendanceId} className="align-top">
                <td className={tdBoldClass}>{formatDateLabel(row.date, timeZone)}</td>
                <td className={tdClass}>
                  <TrackerStatusBadge
                    status={row.status}
                    managerApproved={row.managerApproved}
                    approvalRequired={row.approvalRequired}
                  />
                </td>
                <td className={tdClass}>{formatTimeLabel(row.checkIn, timeZone)}</td>
                <td className={tdClass}>{formatTimeLabel(row.checkOut, timeZone)}</td>
                <td className={tdClass}>
                  {row.trackedMinutes !== null ? formatMinutes(row.trackedMinutes) : "—"}
                </td>
                <td className={tdClass}>
                  {row.approvalRequired
                    ? row.managerApproved
                      ? "Approved"
                      : "Pending"
                    : "Not required"}
                </td>
                <td className={tdClass}>
                  {row.note || row.earlyLeaveReason ? (
                    <div className="space-y-0.5">
                      {row.note && <p>{row.note}</p>}
                      {row.earlyLeaveReason && (
                        <p className="text-xs text-[var(--color-warning-text)]">
                          Early leave: {row.earlyLeaveReason}
                        </p>
                      )}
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
    </div>
  );
}

function WorkingHoursTable({
  rows,
  timeZone,
}: {
  rows: EmployeeWorkingHoursEntry[];
  timeZone: string;
}) {
  if (rows.length === 0)
    return (
      <EmptyState
        title="No completed workday records"
        description="Tracked work hours appear when both check-in and check-out are recorded."
      />
    );
  return (
    <div className="data-table-frame">
      <div className="data-table-scroll">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--color-border)]">
            <tr>
              {["Date", "Check in", "Check out", "Worked"].map((h) => (
                <th key={h} className={thClass}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map((row) => (
              <tr key={row.attendanceId}>
                <td className={tdBoldClass}>{formatDateLabel(row.date, timeZone)}</td>
                <td className={tdClass}>{formatTimeLabel(row.checkIn, timeZone)}</td>
                <td className={tdClass}>{formatTimeLabel(row.checkOut, timeZone)}</td>
                <td className="py-3.5 font-semibold text-[var(--color-foreground)]">
                  {formatMinutes(row.totalMinutes)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ComplaintStatusBadge({ status }: { status: EmployeeComplaintEntry["status"] }) {
  const styles: Record<EmployeeComplaintEntry["status"], string> = {
    new: "bg-[var(--color-danger-muted)] text-[var(--color-danger-text)]",
    reviewing: "bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
    resolved: "bg-[var(--color-success-muted)] text-[var(--color-success-text)]",
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${styles[status]}`}
    >
      {status}
    </span>
  );
}

function ComplaintsTable({ rows, timeZone }: { rows: EmployeeComplaintEntry[]; timeZone: string }) {
  if (rows.length === 0)
    return (
      <EmptyState
        title="No attributable complaints"
        description="Non-anonymous complaints linked to this employee will appear here."
      />
    );
  return (
    <div className="data-table-frame">
      <div className="data-table-scroll">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--color-border)]">
            <tr>
              {["Issue", "Category", "Status", "Created"].map((h) => (
                <th key={h} className={thClass}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map((row) => (
              <tr key={row.complaintId} className="align-top">
                <td className="py-3.5 pr-4">
                  <p className="font-medium text-[var(--color-foreground)]">{row.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--color-muted-foreground)]">
                    {row.description}
                  </p>
                </td>
                <td className={tdClass}>{row.category.replace("_", " ")}</td>
                <td className={tdClass}>
                  <ComplaintStatusBadge status={row.status} />
                </td>
                <td className={tdClass}>{formatDateTimeLabel(row.createdAt, timeZone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
  const [editDraft, setEditDraft] = useState({
    employeeId: "",
    department: "",
    designation: "",
    address: "",
    bloodGroup: "",
    joiningDate: "",
  });
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendancePageSize, setAttendancePageSize] = useState(10);
  const [attendanceStatus, setAttendanceStatus] = useState<ManagerTrackerStatus | "all">("all");
  const [workingHoursPage, setWorkingHoursPage] = useState(1);
  const [workingHoursPageSize, setWorkingHoursPageSize] = useState(10);
  const [complaintsPage, setComplaintsPage] = useState(1);
  const [complaintsPageSize, setComplaintsPageSize] = useState(10);

  useEffect(() => {
    setAttendanceStatus("all");
    setAttendancePage(1);
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        setLoading(true);
        setErrorText("");
        const apiResponse = await fetch(`/api/manager/employees/${userId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await apiResponse.json()) as Partial<EmployeeProfileResponse> & {
          error?: string;
        };
        if (!apiResponse.ok) throw new Error(data.error || "Failed to load employee profile.");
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
          employeeId:
            normalized.employee.employeeId === "—" ? "" : normalized.employee.employeeId || "",
          department: normalized.employee.department || "",
          designation: normalized.employee.designation || "",
          address: normalized.employee.address || "",
          bloodGroup: normalized.employee.bloodGroup || "",
          joiningDate: dateOnlyInputValue(normalized.employee.joiningDate),
        });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        setErrorText(error instanceof Error ? error.message : "Failed to load employee profile.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [refreshKey, userId]);

  const isOwner = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  const membershipId = response.employee.membershipId ?? userId;
  const targetRole = response.employee.role ?? "employee";
  const targetStatus = response.employee.status ?? "active";
  const targetIsOwner = Boolean(response.employee.isSupermanager);

  const filteredAttendance = useMemo(
    () =>
      attendanceStatus === "all"
        ? response.attendance.records
        : response.attendance.records.filter((record) => record.status === attendanceStatus),
    [attendanceStatus, response.attendance.records],
  );
  const paginatedAttendance = useMemo(
    () => paginateRows(filteredAttendance, attendancePage, attendancePageSize),
    [filteredAttendance, attendancePage, attendancePageSize],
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
      setRefreshKey((c) => c + 1);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to update member.");
    } finally {
      setSavingAction("");
    }
  };

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Manager reporting"
        title={loading ? "Employee profile" : response.employee.name || "Employee profile"}
        description="A manager-facing employee record covering identity, tenure, attendance, work hours, and issues."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/employees">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Employees
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRefreshKey((c) => c + 1)}>
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              Refresh
            </Button>
          </>
        }
      />

      {errorText && (
        <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          {errorText}
        </div>
      )}
      {loading && !response.employee.userId && <PageLoadingSkeleton rows={6} />}

      {!errorText && (!loading || response.employee.userId) && (
        <div
          className={cn(
            "space-y-6 transition-opacity",
            loading && "pointer-events-none opacity-60",
          )}
        >
          <SectionCard
            title="Member management"
            description="Company-side employee information is controlled here."
          >
            {editMode ? (
              <div className="grid gap-3 md:grid-cols-4">
                {[
                  {
                    id: "ep-empid",
                    label: "Employee ID",
                    val: editDraft.employeeId,
                    key: "employeeId" as const,
                    type: "text",
                  },
                  {
                    id: "ep-dept",
                    label: "Department",
                    val: editDraft.department,
                    key: "department" as const,
                    type: "text",
                  },
                  {
                    id: "ep-desig",
                    label: "Designation",
                    val: editDraft.designation,
                    key: "designation" as const,
                    type: "text",
                  },
                  {
                    id: "ep-join",
                    label: "Joining date",
                    val: editDraft.joiningDate,
                    key: "joiningDate" as const,
                    type: "date",
                  },
                ].map((f) => (
                  <div key={f.id} className="space-y-1.5">
                    <Label htmlFor={f.id}>{f.label}</Label>
                    <Input
                      id={f.id}
                      type={f.type}
                      value={f.val}
                      onChange={(e) => setEditDraft((c) => ({ ...c, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor="ep-address">Address</Label>
                  <Textarea
                    id="ep-address"
                    value={editDraft.address}
                    onChange={(e) => setEditDraft((c) => ({ ...c, address: e.target.value }))}
                    placeholder="Employee address"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-blood-group">Blood group</Label>
                  <select
                    id="ep-blood-group"
                    value={editDraft.bloodGroup}
                    onChange={(e) => setEditDraft((c) => ({ ...c, bloodGroup: e.target.value }))}
                    className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] shadow-sm outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                  >
                    {BLOOD_GROUP_OPTIONS.map((group) => (
                      <option key={group || "empty"} value={group}>
                        {group || "Select blood group"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-4 flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => setEditMode(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    disabled={savingAction === "edit"}
                    onClick={() => void handleMembershipAction("edit", editDraft)}
                  >
                    {savingAction === "edit" ? "Saving..." : "Save details"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-sm">
                  <p>
                    <span className="font-medium text-[var(--color-foreground)]">Role:</span>{" "}
                    <span className="text-[var(--color-muted-foreground)]">
                      {targetIsOwner
                        ? "Organization owner"
                        : targetRole === "manager"
                          ? "Manager"
                          : "Employee"}
                    </span>
                  </p>
                  <p>
                    <span className="font-medium text-[var(--color-foreground)]">Status:</span>{" "}
                    <span className="capitalize text-[var(--color-muted-foreground)]">
                      {targetStatus}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {targetStatus === "active" && (
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => setEditMode(true)}
                    >
                      Edit company details
                    </Button>
                  )}
                  {isOwner && targetStatus === "active" && targetRole === "employee" && (
                    <Button
                      size="sm"
                      type="button"
                      disabled={savingAction === "promote"}
                      onClick={() => void handleMembershipAction("promote")}
                    >
                      Promote to Manager
                    </Button>
                  )}
                  {isOwner &&
                    targetStatus === "active" &&
                    targetRole === "manager" &&
                    !targetIsOwner && (
                      <Button
                        size="sm"
                        type="button"
                        disabled={savingAction === "grant_owner"}
                        onClick={() => void handleMembershipAction("grant_owner")}
                      >
                        Grant owner access
                      </Button>
                    )}
                  {isOwner &&
                    targetStatus === "active" &&
                    targetRole === "manager" &&
                    targetIsOwner && (
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        disabled={savingAction === "revoke_owner"}
                        onClick={() => void handleMembershipAction("revoke_owner")}
                      >
                        Revoke owner access
                      </Button>
                    )}
                  {isOwner &&
                    targetStatus === "active" &&
                    targetRole === "manager" &&
                    !targetIsOwner && (
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        disabled={savingAction === "demote"}
                        onClick={() => void handleMembershipAction("demote")}
                      >
                        Demote to Employee
                      </Button>
                    )}
                  {isOwner && targetStatus === "active" && !targetIsOwner && (
                    <Button
                      size="sm"
                      variant="destructive"
                      type="button"
                      disabled={savingAction === "deactivate"}
                      onClick={() => void handleMembershipAction("deactivate")}
                    >
                      Deactivate
                    </Button>
                  )}
                </div>
              </div>
            )}
          </SectionCard>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6">
            <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
              <div className="space-y-5">
                <div className="flex min-w-0 items-start gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-primary)]/8 text-[var(--color-primary-text)]">
                    <UserRound className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                      {response.employee.employeeId || "Employee record"}
                    </p>
                    <h2 className="text-2xl font-semibold tracking-tight text-[var(--color-foreground)] sm:text-3xl">
                      {response.employee.name || "Employee profile"}
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {[
                        response.employee.designation ?? "No designation",
                        response.employee.department ?? "No department",
                      ].map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-[var(--color-border)] bg-[var(--color-muted)] px-3 py-0.5 text-xs text-[var(--color-muted-foreground)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      label: "Contact",
                      items: [
                        { icon: Mail, text: response.employee.email || "—" },
                        { icon: Phone, text: response.employee.contactNumber ?? "No phone number" },
                      ],
                    },
                    {
                      label: "Personal",
                      items: [
                        { icon: MapPinned, text: response.employee.address || "No address added" },
                        {
                          icon: UserRound,
                          text: response.employee.bloodGroup
                            ? `Blood group ${response.employee.bloodGroup}`
                            : "No blood group added",
                        },
                      ],
                    },
                    {
                      label: "Employment",
                      items: [
                        {
                          icon: CalendarClock,
                          text: `Joined ${formatDateLabel(response.employee.joiningDate, response.officeTimezone)}`,
                        },
                        {
                          icon: MapPinned,
                          text: `${formatTenure(response.employment.monthsSinceJoined, response.employment.daysSinceJoined)} with the company`,
                        },
                      ],
                    },
                  ].map(({ label, items }) => (
                    <div
                      key={label}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-4"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        {label}
                      </p>
                      <div className="mt-3 space-y-2 text-sm text-[var(--color-foreground)]">
                        {items.map(({ icon: Icon, text }) => (
                          <p key={text} className="flex items-center gap-2">
                            <Icon className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                            {text}
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <StatCard
                  label="Attendance days"
                  value={String(response.employment.totalAttendanceDays)}
                  icon={BarChart3}
                  tone="brand"
                />
                <StatCard
                  label="Worked hours"
                  value={formatMinutes(response.workingHours.totalMinutes)}
                  icon={Clock}
                  tone="sky"
                />
                <StatCard
                  label="Completed days"
                  value={String(response.workingHours.completedDays)}
                  icon={CalendarClock}
                  tone="slate"
                />
                <StatCard
                  label="Issues"
                  value={String(response.employment.totalComplaints)}
                  icon={AlertCircle}
                  tone={response.employment.totalComplaints > 0 ? "rose" : "slate"}
                />
              </div>
            </div>
          </div>

          <SectionCard
            title="Employment summary"
            description="Core employment, attendance, work, and issue totals."
          >
            <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
              <SectionMetric
                label="Tenure"
                value={formatTenure(
                  response.employment.monthsSinceJoined,
                  response.employment.daysSinceJoined,
                )}
              />
              <SectionMetric
                label="Attendance days"
                value={String(response.employment.totalAttendanceDays)}
              />
              <SectionMetric
                label="Complaints"
                value={String(response.employment.totalComplaints)}
              />
              <SectionMetric
                label="Completed days"
                value={String(response.workingHours.completedDays)}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Working hours"
            description="Tracked work time from completed attendance records."
          >
            <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <SectionMetric
                label="Total worked"
                value={formatMinutes(response.workingHours.totalMinutes)}
              />
              <SectionMetric
                label="Average per day"
                value={formatMinutes(response.workingHours.averageMinutesPerCompletedDay)}
              />
              <SectionMetric
                label="Most recent check in"
                value={formatDateTimeLabel(
                  response.workingHours.mostRecentCheckIn,
                  response.officeTimezone,
                )}
              />
              <SectionMetric
                label="Most recent check out"
                value={formatDateTimeLabel(
                  response.workingHours.mostRecentCheckOut,
                  response.officeTimezone,
                )}
              />
            </div>
            <WorkingHoursTable
              rows={paginatedWorkingHours.rows}
              timeZone={response.officeTimezone}
            />
            <div className="mt-4">
              <PaginationControls
                page={paginatedWorkingHours.page}
                pageSize={workingHoursPageSize}
                totalItems={paginatedWorkingHours.totalItems}
                totalPages={paginatedWorkingHours.totalPages}
                busy={loading}
                onPageChange={setWorkingHoursPage}
                onPageSizeChange={(n) => {
                  setWorkingHoursPageSize(n);
                  setWorkingHoursPage(1);
                }}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Attendance record"
            description={
              attendanceStatus === "all"
                ? "Most recent 90 days with attendance status, approval state, notes, and tracked time."
                : `Showing ${MANAGER_TRACKER_STATUS_LABELS[attendanceStatus].toLowerCase()} records from the most recent 90 days.`
            }
            action={
              attendanceStatus !== "all" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAttendanceStatus("all");
                    setAttendancePage(1);
                  }}
                >
                  Show all records
                </Button>
              ) : undefined
            }
          >
            <div className="mb-5 grid gap-3 md:grid-cols-3 xl:grid-cols-5">
              {(
                Object.entries(response.attendance.counts) as Array<[ManagerTrackerStatus, number]>
              ).map(([status, count]) => (
                <SectionMetric
                  key={status}
                  label={MANAGER_TRACKER_STATUS_LABELS[status]}
                  value={String(count)}
                  active={attendanceStatus === status}
                  onClick={() => {
                    setAttendanceStatus(status);
                    setAttendancePage(1);
                  }}
                />
              ))}
            </div>
            <AttendanceHistoryTable
              rows={paginatedAttendance.rows}
              timeZone={response.officeTimezone}
              filterLabel={
                attendanceStatus === "all"
                  ? undefined
                  : MANAGER_TRACKER_STATUS_LABELS[attendanceStatus]
              }
            />
            <div className="mt-4">
              <PaginationControls
                page={paginatedAttendance.page}
                pageSize={attendancePageSize}
                totalItems={paginatedAttendance.totalItems}
                totalPages={paginatedAttendance.totalPages}
                busy={loading}
                onPageChange={setAttendancePage}
                onPageSizeChange={(n) => {
                  setAttendancePageSize(n);
                  setAttendancePage(1);
                }}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Complaint record"
            description="Non-anonymous complaints attributable to this employee."
          >
            <div className="mb-5 grid gap-3 md:grid-cols-4">
              <SectionMetric label="Total issues" value={String(response.complaints.total)} />
              <SectionMetric label="Open" value={String(response.complaints.open)} />
              <SectionMetric label="Reviewing" value={String(response.complaints.reviewing)} />
              <SectionMetric label="Resolved" value={String(response.complaints.resolved)} />
            </div>
            <ComplaintsTable rows={paginatedComplaints.rows} timeZone={response.officeTimezone} />
            <div className="mt-4">
              <PaginationControls
                page={paginatedComplaints.page}
                pageSize={complaintsPageSize}
                totalItems={paginatedComplaints.totalItems}
                totalPages={paginatedComplaints.totalPages}
                busy={loading}
                onPageChange={setComplaintsPage}
                onPageSizeChange={(n) => {
                  setComplaintsPageSize(n);
                  setComplaintsPage(1);
                }}
              />
            </div>
          </SectionCard>

          {!errorText && !response.employee.userId && (
            <EmptyState
              title="Employee not found"
              description="The requested employee record could not be loaded for this workspace."
            />
          )}
        </div>
      )}
    </PageContainer>
  );
}
