import assert from "node:assert/strict";
import test from "node:test";
import { calculatePerformanceIndexMetrics } from "../src/lib/performance-index.ts";

test("documented Example 2 produces 87.5% attendance and 88.93% performance (issue #181: approved leave excluded from the attendance denominator)", () => {
  const metrics = calculatePerformanceIndexMetrics({
    expectedWorkingDays: 26,
    dailyOfficeHours: 8,
    presentCount: 18,
    lateCount: 3,
    lateExcusedCount: 0,
    halfDayCount: 2,
    approvedLeaveCount: 2,
    unapprovedLeaveCount: 1,
    noShowCount: 0,
    totalHoursDecimal: 173.5,
  });

  assert.equal(metrics.attendanceScore, 20);
  assert.equal(metrics.attendancePercentage, 87.5);
  assert.equal(metrics.productivityIndex, 90.36);
  assert.equal(metrics.performanceIndex, 88.93);
});

test("full worked days produce full attendance percentage", () => {
  const metrics = calculatePerformanceIndexMetrics({
    expectedWorkingDays: 3,
    dailyOfficeHours: 8,
    presentCount: 3,
    lateCount: 0,
    halfDayCount: 0,
    approvedLeaveCount: 0,
    unapprovedLeaveCount: 0,
    totalHoursDecimal: 24,
  });

  assert.equal(metrics.attendanceScore, 3);
  assert.equal(metrics.attendancePercentage, 100);
  assert.equal(metrics.productivityIndex, 100);
  assert.equal(metrics.performanceIndex, 100);
});

test("no-show applies an extra attendance point penalty", () => {
  const metrics = calculatePerformanceIndexMetrics({
    expectedWorkingDays: 5,
    dailyOfficeHours: 8,
    presentCount: 4,
    lateCount: 0,
    halfDayCount: 0,
    approvedLeaveCount: 0,
    unapprovedLeaveCount: 1,
    noShowCount: 1,
    totalHoursDecimal: 32,
  });

  assert.equal(metrics.attendanceScore, 2);
  assert.equal(metrics.attendancePercentage, 60);
  assert.equal(metrics.productivityIndex, 80);
  assert.equal(metrics.performanceIndex, 70);
});

test("late penalty reduces displayed worked days, but excused lates still display in late count", () => {
  const metrics = calculatePerformanceIndexMetrics({
    expectedWorkingDays: 10,
    dailyOfficeHours: 8,
    presentCount: 4,
    lateCount: 3,
    lateExcusedCount: 1,
    halfDayCount: 0,
    approvedLeaveCount: 0,
    unapprovedLeaveCount: 0,
    totalHoursDecimal: 80,
  });

  assert.equal(metrics.attendanceScore, 7);
  assert.equal(metrics.attendancePercentage, 70);
  assert.equal(metrics.productivityIndex, 100);
  assert.equal(metrics.performanceIndex, 85);
});
