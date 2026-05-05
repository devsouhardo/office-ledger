import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
import { getCurrentMinutesInTimezone, getTodayInTimezone, isPastLateThreshold, isWithinOfficeHours, toMinutes } from "@/lib/workspace-policy";
import { Attendance, type IAttendanceDocument } from "@/models/Attendance";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Location } from "@/models/Location";
import { safeErrorMessage } from "@/lib/format";

function serializeAttendance(record: IAttendanceDocument) {
  return {
    id: record._id?.toString(),
    date: record.date,
    userId: record.userId.toString(),
    membershipId: record.membershipId?.toString?.(),
    userName: record.userName,
    status: record.status,
    remoteApprovalStatus: record.remoteApprovalStatus,
    lateExcuseStatus: record.lateExcuseStatus,
    lateReason: record.lateReason ?? undefined,
    checkIn: record.checkIn?.toISOString(),
    checkOut: record.checkOut?.toISOString(),
    note: record.note ?? undefined,
    managerApproved: record.managerApproved,
    isEarlyLeave: record.isEarlyLeave ?? false,
    earlyLeaveReason: record.earlyLeaveReason ?? undefined,
  };
}

export async function GET() {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ attendance: [], error: auth.error }, { status: auth.status === 401 ? 401 : 200 });

    const query =
      auth.context.role === "employee"
        ? { locationId: auth.context.locationId, userId: auth.session.user.id }
        : { locationId: auth.context.locationId };

    const records = await Attendance.find(query).sort({ date: -1, checkIn: -1 }).limit(250);
    return NextResponse.json({ attendance: records.map(serializeAttendance) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load attendance.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (auth.context.isSupermanager) return NextResponse.json({ error: "Organization owners are exempt from attendance tracking." }, { status: 400 });

    const { checkInType, note, lateReason } = await req.json();
    const normalizedType = String(checkInType ?? "").trim().toLowerCase();
    if (!["office", "remote"].includes(normalizedType)) {
      return NextResponse.json({ error: "Choose Office check-in or Remote check-in." }, { status: 400 });
    }

    const location = await Location.findById(auth.context.locationId).select("timezone officeStartTime officeEndTime lateThresholdMinutes requireManagerApproval remoteWorkAllowed");
    if (!location) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

    if (normalizedType === "remote" && location.remoteWorkAllowed === false) {
      return NextResponse.json({ error: "Remote check-in is not enabled for this workspace." }, { status: 400 });
    }

    const today = getTodayInTimezone(location.timezone ?? "UTC");
    const approvedFullDayLeave = await LeaveRequest.findOne({
      membershipId: auth.context.membershipId,
      requestKind: "full_day_leave",
      status: "approved",
      startDate: { $lte: today },
      endDate: { $gte: today },
    }).select("_id").lean();
    if (approvedFullDayLeave) {
      return NextResponse.json({ error: "You are on approved leave today. No check-in is required." }, { status: 400 });
    }

    const currentMinutes = getCurrentMinutesInTimezone(location.timezone ?? "UTC");
    const officeStartTime = location.officeStartTime ?? "09:00";
    const officeEndTime = location.officeEndTime ?? "17:30";
    const lateThresholdMinutes = location.lateThresholdMinutes ?? 15;
    const requireManagerApproval = location.requireManagerApproval ?? true;

    if (!isWithinOfficeHours(currentMinutes, officeStartTime, officeEndTime)) {
      return NextResponse.json({ error: `Attendance can only be submitted during office hours: ${officeStartTime} - ${officeEndTime}.` }, { status: 400 });
    }

    const isLate = normalizedType === "office" && isPastLateThreshold(currentMinutes, officeStartTime, officeEndTime, lateThresholdMinutes);
    const status = normalizedType === "remote" ? "remote" : isLate ? "late" : "present";
    const isEmployee = auth.context.role === "employee";
    const remoteApprovalStatus = status === "remote"
      ? isEmployee && requireManagerApproval
        ? "pending"
        : "not_required"
      : undefined;
    const managerApproved = status === "remote" ? remoteApprovalStatus !== "pending" : true;
    const lateExcuseStatus = status === "late" ? (lateReason || note ? "pending" : "none") : "none";

    const record = await Attendance.create({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      membershipId: auth.context.membershipId,
      userId: auth.session.user.id,
      userName: auth.session.user.name ?? "Workspace user",
      date: today,
      status,
      remoteApprovalStatus,
      lateReason: typeof lateReason === "string" ? lateReason.trim() : undefined,
      lateExcuseStatus,
      checkIn: new Date(),
      note: typeof note === "string" && note.trim() ? note.trim() : undefined,
      managerApproved,
    });

    return NextResponse.json({ attendance: serializeAttendance(record) }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "Today already has a check-in for this user." }, { status: 409 });
    }
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create attendance.") }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await req.json();
    const earlyLeaveReason = typeof body?.earlyLeaveReason === "string" ? body.earlyLeaveReason.trim() : "";
    const location = await Location.findById(auth.context.locationId).select("timezone officeEndTime");
    if (!location) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

    const today = getTodayInTimezone(location.timezone ?? "UTC");
    const currentMinutes = getCurrentMinutesInTimezone(location.timezone ?? "UTC");
    const officeEndTime = location.officeEndTime ?? "17:30";
    const isEarlyLeave = currentMinutes < toMinutes(officeEndTime);

    if (isEarlyLeave && !earlyLeaveReason) return NextResponse.json({ error: "A reason is required when leaving early." }, { status: 400 });

    const record = await Attendance.findOne({ locationId: auth.context.locationId, userId: auth.session.user.id, date: today });
    if (!record) return NextResponse.json({ error: "No check-in found for today. Please check in first." }, { status: 404 });
    if (record.checkOut) return NextResponse.json({ error: "You have already checked out today." }, { status: 409 });

    record.checkOut = new Date();
    record.isEarlyLeave = isEarlyLeave;
    if (isEarlyLeave) record.earlyLeaveReason = earlyLeaveReason;
    await record.save();
    return NextResponse.json({ attendance: serializeAttendance(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to check out.") }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { attendanceId, action, note } = await req.json();
    if (!attendanceId) return NextResponse.json({ error: "Attendance id is required." }, { status: 400 });

    const record = await Attendance.findOne({ _id: attendanceId, locationId: auth.context.locationId });
    if (!record) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
    const reviewerMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);

    if (action === "approve_remote") {
      record.remoteApprovalStatus = "approved";
      record.managerApproved = true;
      record.remoteReviewedByMembershipId = reviewerMembershipId;
      record.remoteReviewedAt = new Date();
    } else if (action === "reject_remote") {
      const reviewNote = typeof note === "string" ? note.trim() : "";
      if (!reviewNote) return NextResponse.json({ error: "A rejection note is required." }, { status: 400 });
      record.remoteApprovalStatus = "rejected";
      record.managerApproved = false;
      record.remoteReviewNote = reviewNote;
      record.remoteReviewedByMembershipId = reviewerMembershipId;
      record.remoteReviewedAt = new Date();
    } else if (action === "excuse_late") {
      record.lateExcuseStatus = "excused";
      record.lateReviewedByMembershipId = reviewerMembershipId;
      record.lateReviewedAt = new Date();
      record.lateReviewNote = typeof note === "string" ? note.trim() : undefined;
    } else if (action === "keep_late") {
      record.lateExcuseStatus = "kept_late";
      record.lateReviewedByMembershipId = reviewerMembershipId;
      record.lateReviewedAt = new Date();
      record.lateReviewNote = typeof note === "string" ? note.trim() : undefined;
    } else {
      record.managerApproved = true;
    }

    await record.save();
    return NextResponse.json({ attendance: serializeAttendance(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update attendance.") }, { status: 500 });
  }
}
