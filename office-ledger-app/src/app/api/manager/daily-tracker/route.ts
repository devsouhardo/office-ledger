import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import mongoose, { PipelineStage } from "mongoose";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import {
  buildPagination,
  DEFAULT_MANAGER_REPORT_PAGE_SIZE,
  MANAGER_TRACKER_STATUS_LABELS,
  escapeRegex,
  formatDateKeyInTimeZone,
  normalizeDateKey,
  normalizeFilterValue,
  normalizeTextField,
  parsePositiveInt,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";
import { Attendance } from "@/models/Attendance";
import { Location } from "@/models/Location";
import { User } from "@/models/User";

const TRACKER_STATUS_SET = new Set<ManagerTrackerStatus>(Object.keys(MANAGER_TRACKER_STATUS_LABELS) as ManagerTrackerStatus[]);

function isManagerRole(role?: string | null) {
  return role === "manager" || role === "superadmin";
}

function asSortedOptions(values: unknown[]) {
  return values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
}

function toIsoString(value: unknown) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

interface DailyTrackerAggregationRow {
  _id: mongoose.Types.ObjectId;
  employeeId: string;
  name: string;
  role: "employee" | "manager";
  designation?: string;
  department?: string;
  status: ManagerTrackerStatus;
  checkIn?: Date;
  checkOut?: Date;
  managerApproved?: boolean;
  approvalRequired?: boolean;
  note?: string;
}

interface CountFacet {
  count: number;
}

interface StatusFacet {
  _id: ManagerTrackerStatus;
  count: number;
}

interface DailyTrackerAggregateResult {
  rows: DailyTrackerAggregationRow[];
  totalCount: CountFacet[];
  checkedInCount: CountFacet[];
  pendingApprovalCount: CountFacet[];
  activeSessionCount: CountFacet[];
  statusCounts: StatusFacet[];
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user.locationId || !isManagerRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const location = await Location.findById(session.user.locationId)
      .select("timezone officeEndTime requireManagerApproval")
      .lean();
    const officeTimezone = location?.timezone ?? "UTC";
    const officeEndTime = location?.officeEndTime ?? "17:30";
    const requireManagerApproval = location?.requireManagerApproval ?? true;
    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get("page"), 1, { min: 1 });
    const pageSize = parsePositiveInt(searchParams.get("pageSize"), DEFAULT_MANAGER_REPORT_PAGE_SIZE, {
      min: 5,
      max: 100,
    });
    const skip = (page - 1) * pageSize;
    const search = searchParams.get("search")?.trim() ?? "";
    const department = normalizeFilterValue(searchParams.get("department"));
    const designation = normalizeFilterValue(searchParams.get("designation"));
    const selectedDate = normalizeDateKey(
      searchParams.get("date"),
      formatDateKeyInTimeZone(new Date(), officeTimezone),
    );

    const requestedStatus = normalizeFilterValue(searchParams.get("status"));
    const statusFilter =
      requestedStatus && TRACKER_STATUS_SET.has(requestedStatus as ManagerTrackerStatus)
        ? (requestedStatus as ManagerTrackerStatus)
        : undefined;
    const officeToday = formatDateKeyInTimeZone(new Date(), officeTimezone);

    const locationObjectId = new mongoose.Types.ObjectId(session.user.locationId);
    const baseEmployeeMatch: Record<string, unknown> = {
      locationId: locationObjectId,
      role: { $in: ["employee", "manager"] },
      isActive: { $ne: false },
    };

    if (department) {
      baseEmployeeMatch.department = { $regex: `^${escapeRegex(department)}$`, $options: "i" };
    }

    if (designation) {
      baseEmployeeMatch.designation = { $regex: `^${escapeRegex(designation)}$`, $options: "i" };
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      baseEmployeeMatch.$or = [
        { employeeId: regex },
        { name: regex },
        { designation: regex },
        { department: regex },
        { email: regex },
        { phone: regex },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: baseEmployeeMatch },
      {
        $lookup: {
          from: Attendance.collection.name,
          let: { userId: "$_id", locationId: "$locationId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$userId", "$$userId"] },
                    { $eq: ["$locationId", "$$locationId"] },
                    { $eq: ["$date", selectedDate] },
                  ],
                },
              },
            },
            { $sort: { updatedAt: -1, createdAt: -1 } },
            { $limit: 1 },
            { $project: { status: 1, checkIn: 1, checkOut: 1, managerApproved: 1, note: 1 } },
          ],
          as: "attendanceRecord",
        },
      },
      {
        $addFields: {
          attendanceRecord: { $arrayElemAt: ["$attendanceRecord", 0] },
        },
      },
      {
        $match: {
          $or: [
            { role: "employee" },
            { role: "manager", attendanceRecord: { $ne: null } },
          ],
        },
      },
      {
        $addFields: {
          effectiveStatus: { $ifNull: ["$attendanceRecord.status", "absent"] },
          checkIn: "$attendanceRecord.checkIn",
          checkOut: "$attendanceRecord.checkOut",
          managerApproved: { $ifNull: ["$attendanceRecord.managerApproved", true] },
          approvalRequired: {
            $and: [
              { $eq: ["$role", "employee"] },
              requireManagerApproval,
              { $in: ["$attendanceRecord.status", ["late", "remote"]] },
            ],
          },
          note: "$attendanceRecord.note",
        },
      },
      ...(statusFilter ? [{ $match: { effectiveStatus: statusFilter } }] : []),
      { $sort: { name: 1, employeeId: 1 } },
      {
        $facet: {
          rows: [
            { $skip: skip },
            { $limit: pageSize },
            {
              $project: {
                employeeId: 1,
                name: 1,
                role: 1,
                designation: 1,
                department: 1,
                status: "$effectiveStatus",
                checkIn: 1,
                checkOut: 1,
                managerApproved: 1,
                approvalRequired: 1,
                note: 1,
              },
            },
          ],
          totalCount: [{ $count: "count" }],
          checkedInCount: [{ $match: { checkIn: { $ne: null } } }, { $count: "count" }],
          pendingApprovalCount: [
            { $match: { approvalRequired: true, managerApproved: false } },
            { $count: "count" },
          ],
          activeSessionCount: [
            { $match: { checkIn: { $ne: null }, checkOut: null } },
            { $count: "count" },
          ],
          statusCounts: [{ $group: { _id: "$effectiveStatus", count: { $sum: 1 } } }],
        },
      },
    ];

    const [aggregateResult, totalEmployees, departments, designations] = await Promise.all([
      User.aggregate<DailyTrackerAggregateResult>(pipeline),
      User.countDocuments({ locationId: session.user.locationId, role: { $in: ["employee", "manager"] }, isActive: { $ne: false } }),
      User.distinct("department", { locationId: session.user.locationId, role: { $in: ["employee", "manager"] }, isActive: { $ne: false } }),
      User.distinct("designation", { locationId: session.user.locationId, role: { $in: ["employee", "manager"] }, isActive: { $ne: false } }),
    ]);

    const result = aggregateResult[0];
    const totalItems = result?.totalCount[0]?.count ?? 0;
    const statusCounts = (result?.statusCounts ?? []).reduce<Partial<Record<ManagerTrackerStatus, number>>>(
      (accumulator, entry) => {
        accumulator[entry._id] = entry.count;
        return accumulator;
      },
      {},
    );

    return NextResponse.json({
      data: (result?.rows ?? []).map((row) => ({
        userId: row._id.toString(),
        employeeId: row.employeeId,
        name: row.name,
        role: row.role,
        designation: normalizeTextField(row.designation),
        department: normalizeTextField(row.department),
        checkIn: toIsoString(row.checkIn),
        checkOut: toIsoString(row.checkOut),
        status: row.status,
        managerApproved: row.managerApproved ?? true,
        approvalRequired: Boolean(row.approvalRequired),
        note: normalizeTextField(row.note),
      })),
      filters: {
        departments: asSortedOptions(departments),
        designations: asSortedOptions(designations),
        selectedDate,
        officeTimezone,
        officeEndTime,
        requireManagerApproval,
        isToday: selectedDate === officeToday,
      },
      pagination: buildPagination(page, pageSize, totalItems),
      summary: {
        totalEmployees,
        filteredEmployees: totalItems,
        checkedInCount: result?.checkedInCount[0]?.count ?? 0,
        pendingApprovalCount: result?.pendingApprovalCount[0]?.count ?? 0,
        activeSessionCount: result?.activeSessionCount[0]?.count ?? 0,
        statusCounts,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load daily tracker";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
