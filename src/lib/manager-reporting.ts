export const MANAGER_REPORT_PAGE_SIZES = [10, 20, 50] as const;
export const DEFAULT_MANAGER_REPORT_PAGE_SIZE = MANAGER_REPORT_PAGE_SIZES[1];

export type ManagerTrackerStatus = "present" | "late" | "remote" | "on_leave" | "absent";

export const MANAGER_TRACKER_STATUS_LABELS: Record<ManagerTrackerStatus, string> = {
  present: "Present",
  late: "Late",
  remote: "Remote",
  on_leave: "On leave",
  absent: "Absent",
};

export interface ManagerReportPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ManagerReportFilters {
  departments: string[];
  designations: string[];
}

export interface EmployeeMasterchartRow {
  userId: string;
  membershipId?: string;
  employeeId: string;
  name: string;
  designation: string | null;
  department: string | null;
  joiningDate: string | null;
  address?: string | null;
  bloodGroup?: string | null;
  contactNumber: string | null;
  email: string;
  role?: "employee" | "manager";
  status?: "active" | "pending" | "rejected" | "deactivated";
  isSupermanager?: boolean;
}

export interface DailyTrackerRow {
  userId: string;
  employeeId: string;
  name: string;
  role: "employee" | "manager";
  designation: string | null;
  department: string | null;
  checkIn: string | null;
  checkOut: string | null;
  status: ManagerTrackerStatus;
  managerApproved: boolean;
  approvalRequired: boolean;
  note: string | null;
}

export interface EmployeeMasterchartResponse {
  data: EmployeeMasterchartRow[];
  filters: ManagerReportFilters;
  pagination: ManagerReportPagination;
  summary: {
    totalEmployees: number;
    filteredEmployees: number;
  };
}

export type PerformanceRankingMetric =
  | "performanceIndex"
  | "attendancePercentage"
  | "productivityIndex";

export interface PerformanceIndexRow {
  userId: string;
  membershipId?: string;
  employeeId: string;
  name: string;
  designation: string | null;
  department: string | null;
  joiningDate: string | null;
  effectiveStart: string | null;
  expectedWorkingDays: number;
  dailyOfficeHours: number;
  presentCount: number;
  lateCount: number;
  halfDayCount: number;
  absentCount: number;
  noShowCount: number;
  paidLeaveCount: number;
  sickLeaveCount: number;
  casualLeaveCount: number;
  unpaidLeaveCount: number;
  approvedLeaves: number;
  totalWorkingHours: number;
  attendanceScore: number;
  attendancePercentage: number;
  productivityIndex: number;
  performanceIndex: number;
}

export interface PerformanceIndexResponse {
  data: PerformanceIndexRow[];
  filters: ManagerReportFilters & {
    startDate: string;
    endDate: string;
    officeTimezone: string;
    expectedWorkingDays: number;
    dailyOfficeHours: number;
    rankingMetric: PerformanceRankingMetric;
    generatedAt: string;
  };
  pagination: ManagerReportPagination;
  permissions?: {
    canCorrectRecords?: boolean;
  };
  summary: {
    totalEmployees: number;
    filteredEmployees: number;
    averageAttendancePercentage: number;
    averageProductivityIndex: number;
    averagePerformanceIndex: number;
    topPerformer: {
      name: string;
      employeeId: string;
      performanceIndex: number;
    } | null;
  };
}

export type EmployeeTaskStatus = "backlog" | "todo" | "in_progress" | "done" | "blocked";
export type EmployeeTaskPriority = "low" | "medium" | "high" | "urgent";
export type EmployeeComplaintStatus = "new" | "reviewing" | "resolved";
export type EmployeeComplaintCategory =
  | "office_issue"
  | "hr_issue"
  | "technical_issue"
  | "management_issue";

export interface EmployeeProfileIdentity {
  userId: string;
  membershipId?: string;
  role?: "employee" | "manager";
  status?: "active" | "pending" | "rejected" | "deactivated";
  isSupermanager?: boolean;
  employeeId: string;
  name: string;
  email: string;
  contactNumber: string | null;
  department: string | null;
  designation: string | null;
  joiningDate: string | null;
  address?: string | null;
  bloodGroup?: string | null;
}

export interface EmployeeWorkingHoursEntry {
  attendanceId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  totalMinutes: number;
}

export interface EmployeeAttendanceEntry {
  attendanceId: string;
  date: string;
  status: ManagerTrackerStatus;
  checkIn: string | null;
  checkOut: string | null;
  note: string | null;
  managerApproved: boolean;
  approvalRequired: boolean;
  isEarlyLeave: boolean;
  earlyLeaveReason: string | null;
  trackedMinutes: number | null;
}

export interface EmployeeTaskEntry {
  taskId: string;
  title: string;
  description: string | null;
  priority: EmployeeTaskPriority;
  status: EmployeeTaskStatus;
  deadline: string;
  assignedToName: string;
  assignedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeComplaintEntry {
  complaintId: string;
  title: string;
  description: string;
  category: EmployeeComplaintCategory;
  status: EmployeeComplaintStatus;
  authorLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeMeetingEntry {
  meetingId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  description: string | null;
  meetingLink: string | null;
  organizerName: string;
  conflictWithPrayer: boolean;
  conflictWithMeeting: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeProfileResponse {
  officeTimezone: string;
  employee: EmployeeProfileIdentity;
  employment: {
    monthsSinceJoined: number;
    daysSinceJoined: number;
    totalAttendanceDays: number;
    totalAssignedTasks: number;
    totalComplaints: number;
    totalMeetings: number;
  };
  attendance: {
    counts: Record<ManagerTrackerStatus, number>;
    records: EmployeeAttendanceEntry[];
  };
  workingHours: {
    totalMinutes: number;
    averageMinutesPerCompletedDay: number;
    completedDays: number;
    mostRecentCheckIn: string | null;
    mostRecentCheckOut: string | null;
    history: EmployeeWorkingHoursEntry[];
  };
  tasks: {
    total: number;
    open: number;
    done: number;
    blocked: number;
    records: EmployeeTaskEntry[];
  };
  complaints: {
    total: number;
    open: number;
    resolved: number;
    reviewing: number;
    records: EmployeeComplaintEntry[];
  };
  meetings: {
    total: number;
    records: EmployeeMeetingEntry[];
  };
}

export interface DailyTrackerResponse {
  data: DailyTrackerRow[];
  filters: ManagerReportFilters & {
    selectedDate: string;
    officeTimezone: string;
    officeEndTime: string;
    requireManagerApproval: boolean;
    isToday: boolean;
  };
  pagination: ManagerReportPagination;
  permissions?: {
    canCorrectRecords?: boolean;
  };
  summary: {
    totalEmployees: number;
    filteredEmployees: number;
    checkedInCount: number;
    pendingApprovalCount: number;
    activeSessionCount: number;
    statusCounts: Partial<Record<ManagerTrackerStatus, number>>;
  };
}

export function parsePositiveInt(
  value: string | null,
  fallback: number,
  options?: { min?: number; max?: number },
) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    return fallback;
  }

  const min = options?.min ?? Number.MIN_SAFE_INTEGER;
  const max = options?.max ?? Number.MAX_SAFE_INTEGER;

  if (parsed < min || parsed > max) {
    return fallback;
  }

  return parsed;
}

export function normalizeFilterValue(value: string | null) {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim();
  if (!normalized || normalized.toLowerCase() === "all") {
    return undefined;
  }

  return normalized;
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeTextField(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

export function buildPagination(
  page: number,
  pageSize: number,
  totalItems: number,
): ManagerReportPagination {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: totalItems > 0 ? Math.ceil(totalItems / pageSize) : 1,
  };
}

export function formatDateKeyInTimeZone(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Preserve a database date value as a date-input key without applying a timezone. */
export function dateOnlyInputValue(value: string | null | undefined) {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
  return match?.[1] ?? "";
}

export function currentMonthRangeInTimeZone(date: Date, timeZone: string) {
  const [yearText, monthText] = formatDateKeyInTimeZone(date, timeZone).split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${yearText}-${monthText}-01`,
    endDate: `${yearText}-${monthText}-${String(endDay).padStart(2, "0")}`,
  };
}

function dateTimePartsInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

/** Resolve an office-local date and time to its UTC instant. */
export function dateTimeInTimeZone(dateKey: string, time: string, timeZone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let candidate = desiredAsUtc;

  // Resolve the zone offset at the target instant. The second pass handles an
  // offset transition between the initial UTC guess and the resolved instant.
  for (let pass = 0; pass < 2; pass += 1) {
    const actual = dateTimePartsInTimeZone(new Date(candidate), timeZone);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    );
    candidate += desiredAsUtc - actualAsUtc;
  }
  return new Date(candidate);
}

export function normalizeDateKey(value: string | null, fallback: string) {
  if (!value) {
    return fallback;
  }

  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}
