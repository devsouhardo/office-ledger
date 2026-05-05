import type { PerformanceRankingMetric } from "@/lib/manager-reporting";
import { toMinutes } from "@/lib/workspace-policy";

export type AttendanceLeaveType = "paid" | "sick" | "casual" | "unpaid";

export interface AttendancePerformanceRecord {
  date: string;
  status: "present" | "late" | "remote" | "on_leave" | "absent";
  leaveType?: string | null;
  note?: string | null;
  checkIn?: Date | string | null;
  checkOut?: Date | string | null;
}

export interface PerformanceMetricsInput {
  presentCount: number;
  lateCount: number;
  halfDayCount: number;
  absentCount: number;
  paidLeaveCount: number;
  sickLeaveCount: number;
  casualLeaveCount: number;
  unpaidLeaveCount: number;
  totalWorkingHours: number;
  dailyOfficeHours: number;
  expectedWorkingDays: number;
}

export interface PerformanceMetricsResult {
  approvedLeaves: number;
  unapprovedLeaveCount: number;
  attendanceScore: number;
  attendancePercentage: number;
  productivityIndex: number;
  performanceIndex: number;
}

const LEAVE_HINTS: Array<{ type: AttendanceLeaveType; patterns: string[] }> = [
  { type: "unpaid", patterns: ["unpaid", "without pay", "lwop"] },
  { type: "sick", patterns: ["sick", "medical", "doctor"] },
  { type: "casual", patterns: ["casual", "personal"] },
];

function roundMetric(value: number, precision = 2) {
  return Number(value.toFixed(precision));
}

export function deriveDailyOfficeHours(officeStartTime: string, officeEndTime: string) {
  const startMinutes = toMinutes(officeStartTime);
  const endMinutes = toMinutes(officeEndTime);
  const totalMinutes = endMinutes >= startMinutes ? endMinutes - startMinutes : 1440 - startMinutes + endMinutes;

  return roundMetric(totalMinutes / 60);
}

export function toDateKey(value: Date | string) {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
  }

  return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
}

function createUtcDate(dateKey: string) {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

export function maxDateKey(left: string, right: string) {
  return left >= right ? left : right;
}

export function buildWorkingDateKeys(startDateKey: string, endDateKey: string, weekendDays: number[]) {
  const normalizedWeekendDays = new Set(weekendDays);
  const result: string[] = [];
  const cursor = createUtcDate(startDateKey);
  const boundary = createUtcDate(endDateKey);

  while (cursor <= boundary) {
    if (!normalizedWeekendDays.has(cursor.getUTCDay())) {
      result.push(cursor.toISOString().slice(0, 10));
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

export function resolveLeaveType(record: Pick<AttendancePerformanceRecord, "leaveType" | "note">) {
  const explicitType = typeof record.leaveType === "string" ? record.leaveType.trim().toLowerCase() : "";
  if (explicitType === "paid" || explicitType === "sick" || explicitType === "casual" || explicitType === "unpaid") {
    return explicitType as AttendanceLeaveType;
  }

  const normalizedNote = record.note?.trim().toLowerCase() ?? "";
  for (const hint of LEAVE_HINTS) {
    if (hint.patterns.some((pattern) => normalizedNote.includes(pattern))) {
      return hint.type;
    }
  }

  return "paid";
}

export function getTrackedHours(record: Pick<AttendancePerformanceRecord, "checkIn" | "checkOut">, dailyOfficeHours: number) {
  if (!record.checkIn) {
    return 0;
  }

  const start = new Date(record.checkIn).getTime();
  if (Number.isNaN(start)) {
    return 0;
  }

  if (!record.checkOut) {
    return roundMetric(dailyOfficeHours);
  }

  const end = new Date(record.checkOut).getTime();
  if (Number.isNaN(end) || end < start) {
    return 0;
  }

  return roundMetric((end - start) / 3600000);
}

export function calculatePerformanceMetrics(input: PerformanceMetricsInput): PerformanceMetricsResult {
  const approvedLeaves = input.paidLeaveCount + input.sickLeaveCount + input.casualLeaveCount;
  const unapprovedLeaveCount = input.absentCount + input.unpaidLeaveCount;
  const latePenalty = Math.floor(input.lateCount / 3);
  const attendanceScore = roundMetric(
    input.presentCount +
      input.lateCount +
      input.halfDayCount -
      (latePenalty + input.halfDayCount * 0.5 + unapprovedLeaveCount),
  );
  const denominator = Math.max(input.expectedWorkingDays - approvedLeaves, 0);
  const attendancePercentage =
    denominator > 0 ? roundMetric((attendanceScore / denominator) * 100) : 0;
  const productivityIndex =
    denominator > 0 && input.dailyOfficeHours > 0
      ? roundMetric((input.totalWorkingHours / (denominator * input.dailyOfficeHours)) * 100)
      : 0;

  return {
    approvedLeaves,
    unapprovedLeaveCount,
    attendanceScore,
    attendancePercentage,
    productivityIndex,
    performanceIndex: roundMetric((attendancePercentage + productivityIndex) / 2),
  };
}

export function getRankingMetricValue(
  metrics: Pick<PerformanceMetricsResult, "attendancePercentage" | "productivityIndex" | "performanceIndex">,
  rankingMetric: PerformanceRankingMetric,
) {
  if (rankingMetric === "attendancePercentage") {
    return metrics.attendancePercentage;
  }

  if (rankingMetric === "productivityIndex") {
    return metrics.productivityIndex;
  }

  return metrics.performanceIndex;
}
