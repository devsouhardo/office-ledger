import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import {
  getCurrentMinutesInTimezone,
  isPastLateThreshold,
  isWithinOfficeHours,
  shouldRequireAttendanceReason,
  shouldRequireManagerApproval,
  toMinutes,
} from "@/lib/workspace-policy";
import { Attendance } from "@/models/Attendance";
import { Location } from "@/models/Location";

const attendanceStatuses = new Set(["present", "late", "remote", "on_leave", "absent"]);
const leaveTypes = new Set(["paid", "sick", "casual", "unpaid"]);

function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function serializeAttendance(record: {
  _id: unknown;
  date: string;
  userId: { toString(): string };
  userName: string;
  status: string;
  leaveType?: string | null;
  checkIn?: Date | null;
  checkOut?: Date | null;
  note?: string | null;
  managerApproved: boolean;
  isEarlyLeave?: boolean;
  earlyLeaveReason?: string | null;
}) {
  return {
    id: record._id?.toString(),
    date: record.date,
    userId: record.userId.toString(),
    userName: record.userName,
    status: record.status,
    leaveType: record.leaveType ?? undefined,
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
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ attendance: [] }, { status: session ? 200 : 401 });
    }

    await connectDB();

    const query =
      session.user.role === "employee"
        ? { locationId: session.user.locationId, userId: session.user.id }
        : { locationId: session.user.locationId };

    const records = await Attendance.find(query).sort({ date: -1, checkIn: -1 }).limit(250);

    return NextResponse.json({ attendance: records.map(serializeAttendance) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load attendance";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ error: "Workspace setup is required before check-in" }, { status: 400 });
    }

    const { status, note, leaveType } = await req.json();
    const normalizedStatus = String(status ?? "");
    const normalizedNote = typeof note === "string" ? note.trim() : "";
    const normalizedLeaveType = typeof leaveType === "string" ? leaveType.trim().toLowerCase() : "";

    if (!attendanceStatuses.has(normalizedStatus)) {
      return NextResponse.json({ error: "Invalid attendance status" }, { status: 400 });
    }

    if (normalizedStatus === "on_leave" && !leaveTypes.has(normalizedLeaveType)) {
      return NextResponse.json({ error: "A valid leave type is required for leave attendance." }, { status: 400 });
    }

    await connectDB();
    const location = await Location.findById(session.user.locationId).select(
      "timezone officeStartTime officeEndTime lateThresholdMinutes requireManagerApproval",
    );
    if (!location) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const today = formatDateKeyInTimeZone(new Date(), location.timezone ?? "UTC");
    const currentMinutes = getCurrentMinutesInTimezone(location.timezone ?? "UTC");
    const officeStartTime = location.officeStartTime ?? "09:00";
    const officeEndTime = location.officeEndTime ?? "17:30";
    const lateThresholdMinutes = location.lateThresholdMinutes ?? 15;
    const requireManagerApproval = location.requireManagerApproval ?? true;

    if (shouldRequireAttendanceReason(session.user.role, normalizedStatus, requireManagerApproval) && !normalizedNote) {
      return NextResponse.json({ error: "A reason is required for late or remote attendance." }, { status: 400 });
    }

    if (
      session.user.role === "employee" &&
      !isWithinOfficeHours(
        currentMinutes,
        officeStartTime,
        officeEndTime,
      )
    ) {
      return NextResponse.json(
        {
          error: `Attendance can only be submitted during office hours: ${officeStartTime} - ${officeEndTime}.`,
        },
        { status: 400 },
      );
    }

    if (
      session.user.role === "employee" &&
      normalizedStatus === "present" &&
      isPastLateThreshold(currentMinutes, officeStartTime, officeEndTime, lateThresholdMinutes)
    ) {
      return NextResponse.json(
        {
          error: `Present check-in is unavailable after the ${lateThresholdMinutes}-minute late threshold. Use Late instead.`,
        },
        { status: 400 },
      );
    }

    const record = await Attendance.create({
      locationId: session.user.locationId,
      userId: session.user.id,
      userName: session.user.name ?? "Workspace user",
      date: today,
      status: normalizedStatus,
      leaveType: normalizedStatus === "on_leave" ? normalizedLeaveType : undefined,
      checkIn: new Date(),
      note: normalizedNote || undefined,
      managerApproved: !shouldRequireManagerApproval(
        session.user.role,
        normalizedStatus,
        requireManagerApproval,
      ),
    });

    return NextResponse.json({ attendance: serializeAttendance(record) }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "Today already has a check-in for this user." }, { status: 409 });
    }

    const message = error instanceof Error ? error.message : "Failed to create attendance";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ error: "Workspace setup is required before check-out" }, { status: 400 });
    }

    const body = await req.json();
    const earlyLeaveReason = typeof body?.earlyLeaveReason === "string" ? body.earlyLeaveReason.trim() : "";

    await connectDB();
    const location = await Location.findById(session.user.locationId).select(
      "timezone officeEndTime",
    );
    if (!location) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const today = formatDateKeyInTimeZone(new Date(), location.timezone ?? "UTC");
    const currentMinutes = getCurrentMinutesInTimezone(location.timezone ?? "UTC");
    const officeEndTime = location.officeEndTime ?? "17:30";
    const officeEndMinutes = toMinutes(officeEndTime);

    // Detect early leave: current time is strictly before office end time
    const isEarlyLeave = currentMinutes < officeEndMinutes;

    if (isEarlyLeave && !earlyLeaveReason) {
      return NextResponse.json(
        { error: "A reason is required when leaving early." },
        { status: 400 },
      );
    }

    // Find today's open attendance record for this user
    const record = await Attendance.findOne({
      locationId: session.user.locationId,
      userId: session.user.id,
      date: today,
    });

    if (!record) {
      return NextResponse.json({ error: "No check-in found for today. Please check in first." }, { status: 404 });
    }

    if (record.checkOut) {
      return NextResponse.json({ error: "You have already checked out today." }, { status: 409 });
    }

    record.checkOut = new Date();
    record.isEarlyLeave = isEarlyLeave;
    if (isEarlyLeave) {
      record.earlyLeaveReason = earlyLeaveReason;
    }
    await record.save();

    return NextResponse.json({ attendance: serializeAttendance(record) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to check out";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId || !["manager", "superadmin"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { attendanceId } = await req.json();
    if (!attendanceId) {
      return NextResponse.json({ error: "Attendance id is required" }, { status: 400 });
    }

    await connectDB();

    const record = await Attendance.findOneAndUpdate(
      { _id: attendanceId, locationId: session.user.locationId },
      { managerApproved: true },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Attendance record not found" }, { status: 404 });
    }

    return NextResponse.json({ attendance: serializeAttendance(record) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update attendance";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
