import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import {
  buildPagination,
  DEFAULT_MANAGER_REPORT_PAGE_SIZE,
  escapeRegex,
  normalizeDateKey,
  normalizeFilterValue,
  normalizeTextField,
  parsePositiveInt,
  type PerformanceIndexResponse,
  type PerformanceRankingMetric,
} from "@/lib/manager-reporting";
import {
  buildWorkingDateKeys,
  calculatePerformanceMetrics,
  deriveDailyOfficeHours,
  getRankingMetricValue,
  getTrackedHours,
  maxDateKey,
  resolveLeaveType,
  toDateKey,
} from "@/lib/performance-index";
import { Attendance } from "@/models/Attendance";
import { Location } from "@/models/Location";
import { User } from "@/models/User";

function isManagerRole(role?: string | null) {
  return role === "manager" || role === "superadmin";
}

function asSortedOptions(values: unknown[]) {
  return values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
}

function formatDateKeyInTimeZone(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getDefaultRangeForTimezone(timeZone: string) {
  const todayKey = formatDateKeyInTimeZone(new Date(), timeZone);
  const [year, month] = todayKey.split("-").map(Number);

  return {
    startDate: `${todayKey.slice(0, 7)}-01`,
    endDate: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

function parsePositiveFloat(value: string | null) {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

function resolveRankingMetric(value: string | null): PerformanceRankingMetric {
  if (value === "attendancePercentage" || value === "productivityIndex" || value === "performanceIndex") {
    return value;
  }

  return "performanceIndex";
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user.locationId || !isManagerRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get("page"), 1, { min: 1 });
    const pageSize = parsePositiveInt(searchParams.get("pageSize"), DEFAULT_MANAGER_REPORT_PAGE_SIZE, {
      min: 5,
      max: 100,
    });
    const search = searchParams.get("search")?.trim() ?? "";
    const department = normalizeFilterValue(searchParams.get("department"));
    const designation = normalizeFilterValue(searchParams.get("designation"));
    const rankingMetric = resolveRankingMetric(searchParams.get("rankingMetric"));
    const manualDailyOfficeHours = parsePositiveFloat(searchParams.get("dailyOfficeHours"));
    const manualExpectedWorkingDays = parsePositiveInt(searchParams.get("expectedWorkingDays"), 0, { min: 0, max: 366 });

    await connectDB();

    const location = await Location.findById(session.user.locationId)
      .select("timezone officeStartTime officeEndTime weekendDays")
      .lean();

    if (!location) {
      return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    }

    const timezone = location.timezone ?? "UTC";
    const defaultRange = getDefaultRangeForTimezone(timezone);
    const startDate = normalizeDateKey(searchParams.get("startDate"), defaultRange.startDate);
    const endDate = normalizeDateKey(searchParams.get("endDate"), defaultRange.endDate);

    if (startDate > endDate) {
      return NextResponse.json({ error: "Start date cannot be later than end date." }, { status: 400 });
    }

    const weekendDays = Array.isArray(location.weekendDays) ? location.weekendDays : [5, 6];
    const officeStartTime = location.officeStartTime ?? "09:00";
    const officeEndTime = location.officeEndTime ?? "17:30";
    const dailyOfficeHours = manualDailyOfficeHours ?? deriveDailyOfficeHours(officeStartTime, officeEndTime);
    const baseWorkingDateKeys = buildWorkingDateKeys(startDate, endDate, weekendDays);
    const baseExpectedWorkingDays =
      manualExpectedWorkingDays > 0 ? Math.min(manualExpectedWorkingDays, baseWorkingDateKeys.length) : baseWorkingDateKeys.length;
    const workingDateSet = new Set(baseWorkingDateKeys);

    const baseQuery: Record<string, unknown> = {
      locationId: session.user.locationId,
      role: "employee",
      isActive: { $ne: false },
    };
    const query: Record<string, unknown> = { ...baseQuery };

    if (department) {
      query.department = { $regex: `^${escapeRegex(department)}$`, $options: "i" };
    }

    if (designation) {
      query.designation = { $regex: `^${escapeRegex(designation)}$`, $options: "i" };
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { employeeId: regex },
        { name: regex },
        { designation: regex },
        { department: regex },
      ];
    }

    const [employees, totalEmployees, departments, designations] = await Promise.all([
      User.find(query)
        .select("employeeId name designation department joiningDate effectiveStart createdAt")
        .sort({ name: 1, employeeId: 1 })
        .lean(),
      User.countDocuments(baseQuery),
      User.distinct("department", baseQuery),
      User.distinct("designation", baseQuery),
    ]);

    const employeeIds = employees.map((employee) => employee._id);
    const attendanceRecords =
      employeeIds.length > 0
        ? await Attendance.find({
            locationId: session.user.locationId,
            userId: { $in: employeeIds },
            date: { $gte: startDate, $lte: endDate },
          })
            .select("userId date status leaveType note checkIn checkOut")
            .sort({ date: 1, createdAt: 1 })
            .lean()
        : [];

    const attendanceByUser = new Map<string, typeof attendanceRecords>();
    for (const record of attendanceRecords) {
      const key = record.userId.toString();
      const bucket = attendanceByUser.get(key);
      if (bucket) {
        bucket.push(record);
      } else {
        attendanceByUser.set(key, [record]);
      }
    }

    const rows = employees.map((employee) => {
      const joiningDate = toDateKey(employee.joiningDate ?? employee.createdAt);
      const effectiveStart = toDateKey(employee.effectiveStart ?? employee.joiningDate ?? employee.createdAt);
      const employeeStartDate = effectiveStart ? maxDateKey(startDate, effectiveStart) : startDate;
      const employeeWorkingDays =
        employeeStartDate <= endDate ? buildWorkingDateKeys(employeeStartDate, endDate, weekendDays) : [];
      const expectedWorkingDays =
        baseExpectedWorkingDays > 0 ? Math.min(baseExpectedWorkingDays, employeeWorkingDays.length) : employeeWorkingDays.length;

      let presentCount = 0;
      let lateCount = 0;
      let halfDayCount = 0;
      let explicitAbsentCount = 0;
      let noShowCount = 0;
      let paidLeaveCount = 0;
      let sickLeaveCount = 0;
      let casualLeaveCount = 0;
      let unpaidLeaveCount = 0;
      let totalWorkingHours = 0;
      let workedRecordedDays = 0;

      const employeeRecords = (attendanceByUser.get(employee._id.toString()) ?? []).filter(
        (record) => record.date >= employeeStartDate && workingDateSet.has(record.date),
      );

      for (const record of employeeRecords) {
        if (record.status === "on_leave") {
          const leaveType = resolveLeaveType(record);
          if (leaveType === "paid") {
            paidLeaveCount += 1;
          } else if (leaveType === "sick") {
            sickLeaveCount += 1;
          } else if (leaveType === "casual") {
            casualLeaveCount += 1;
          } else {
            unpaidLeaveCount += 1;
          }
          continue;
        }

        if (record.status === "absent") {
          explicitAbsentCount += 1;
          continue;
        }

        workedRecordedDays += 1;
        const trackedHours = getTrackedHours(record, dailyOfficeHours);
        totalWorkingHours += trackedHours;

        const isHalfDay = dailyOfficeHours > 0 && trackedHours > 0 && trackedHours <= dailyOfficeHours / 2;

        if (record.status === "late") {
          lateCount += 1;
        } else if (!isHalfDay) {
          presentCount += 1;
        }

        if (isHalfDay) {
          halfDayCount += 1;
        }
      }

      const approvedLeaves = paidLeaveCount + sickLeaveCount + casualLeaveCount;
      noShowCount = Math.max(
        expectedWorkingDays - approvedLeaves - unpaidLeaveCount - workedRecordedDays - explicitAbsentCount,
        0,
      );
      const absentCount = explicitAbsentCount + noShowCount;
      const metrics = calculatePerformanceMetrics({
        presentCount,
        lateCount,
        halfDayCount,
        absentCount,
        paidLeaveCount,
        sickLeaveCount,
        casualLeaveCount,
        unpaidLeaveCount,
        totalWorkingHours: Number(totalWorkingHours.toFixed(2)),
        dailyOfficeHours,
        expectedWorkingDays,
      });

      return {
        userId: employee._id.toString(),
        employeeId: employee.employeeId,
        name: employee.name,
        designation: normalizeTextField(employee.designation),
        department: normalizeTextField(employee.department),
        joiningDate: joiningDate ? new Date(`${joiningDate}T00:00:00.000Z`).toISOString() : null,
        effectiveStart: effectiveStart ? new Date(`${effectiveStart}T00:00:00.000Z`).toISOString() : null,
        expectedWorkingDays,
        dailyOfficeHours,
        presentCount,
        lateCount,
        halfDayCount,
        absentCount,
        noShowCount,
        paidLeaveCount,
        sickLeaveCount,
        casualLeaveCount,
        unpaidLeaveCount,
        approvedLeaves: metrics.approvedLeaves,
        totalWorkingHours: Number(totalWorkingHours.toFixed(2)),
        attendanceScore: metrics.attendanceScore,
        attendancePercentage: metrics.attendancePercentage,
        productivityIndex: metrics.productivityIndex,
        performanceIndex: metrics.performanceIndex,
      };
    });

    rows.sort((left, right) => {
      const metricDelta =
        getRankingMetricValue(right, rankingMetric) - getRankingMetricValue(left, rankingMetric);
      if (metricDelta !== 0) {
        return metricDelta;
      }

      const performanceDelta = right.performanceIndex - left.performanceIndex;
      if (performanceDelta !== 0) {
        return performanceDelta;
      }

      return left.name.localeCompare(right.name);
    });

    const skip = (page - 1) * pageSize;
    const pagedRows = rows.slice(skip, skip + pageSize);
    const filteredEmployees = rows.length;
    const averageAttendancePercentage =
      filteredEmployees > 0
        ? Number((rows.reduce((sum, row) => sum + row.attendancePercentage, 0) / filteredEmployees).toFixed(2))
        : 0;
    const averageProductivityIndex =
      filteredEmployees > 0
        ? Number((rows.reduce((sum, row) => sum + row.productivityIndex, 0) / filteredEmployees).toFixed(2))
        : 0;
    const averagePerformanceIndex =
      filteredEmployees > 0
        ? Number((rows.reduce((sum, row) => sum + row.performanceIndex, 0) / filteredEmployees).toFixed(2))
        : 0;

    const payload: PerformanceIndexResponse = {
      data: pagedRows,
      filters: {
        departments: asSortedOptions(departments),
        designations: asSortedOptions(designations),
        startDate,
        endDate,
        officeTimezone: timezone,
        expectedWorkingDays: baseExpectedWorkingDays,
        dailyOfficeHours,
        rankingMetric,
        generatedAt: new Date().toISOString(),
      },
      pagination: buildPagination(page, pageSize, filteredEmployees),
      summary: {
        totalEmployees,
        filteredEmployees,
        averageAttendancePercentage,
        averageProductivityIndex,
        averagePerformanceIndex,
        topPerformer:
          rows.length > 0
            ? {
                name: rows[0].name,
                employeeId: rows[0].employeeId,
                performanceIndex: rows[0].performanceIndex,
              }
            : null,
      },
    };

    return NextResponse.json(payload);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load performance index.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
