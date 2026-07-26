export interface PerformanceIndexMetricInput {
  expectedWorkingDays: number;
  dailyOfficeHours: number;
  presentCount: number;
  lateCount: number;
  lateExcusedCount?: number;
  halfDayCount: number;
  approvedLeaveCount: number;
  unapprovedLeaveCount: number;
  noShowCount?: number;
  totalHoursDecimal: number;
}

export interface PerformanceIndexMetrics {
  attendanceScore: number;
  attendancePercentage: number;
  productivityIndex: number;
  performanceIndex: number;
}

function roundMetric(value: number) {
  return Number.isFinite(value) ? Number(value.toFixed(2)) : 0;
}

export function calculatePerformanceIndexMetrics(
  input: PerformanceIndexMetricInput,
): PerformanceIndexMetrics {
  const penalizedLateCount = Math.max(input.lateCount - (input.lateExcusedCount ?? 0), 0);
  const latePenalty = Math.floor(penalizedLateCount / 3);
  const attendanceScore =
    input.presentCount +
    input.lateCount -
    latePenalty +
    input.halfDayCount * 0.5 -
    input.unapprovedLeaveCount -
    (input.noShowCount ?? 0);
  const displayedWorkedDays =
    input.presentCount +
    input.lateCount +
    input.halfDayCount * 0.5 -
    latePenalty -
    (input.noShowCount ?? 0);
  const attendancePercentage =
    input.expectedWorkingDays > 0 ? (displayedWorkedDays / input.expectedWorkingDays) * 100 : 0;
  const effectiveExpectedDays = input.expectedWorkingDays - input.approvedLeaveCount;
  const productivityIndex =
    effectiveExpectedDays > 0 && input.dailyOfficeHours > 0
      ? (input.totalHoursDecimal / (effectiveExpectedDays * input.dailyOfficeHours)) * 100
      : 0;
  const performanceIndex = (attendancePercentage + productivityIndex) / 2;

  return {
    attendanceScore: roundMetric(attendanceScore),
    attendancePercentage: roundMetric(attendancePercentage),
    productivityIndex: roundMetric(productivityIndex),
    performanceIndex: roundMetric(performanceIndex),
  };
}
