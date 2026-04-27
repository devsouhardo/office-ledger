import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import mongoose from "mongoose";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { escapeRegex, normalizeTextField, type EmployeeProfileResponse, type ManagerTrackerStatus } from "@/lib/manager-reporting";
import { Attendance } from "@/models/Attendance";
import { Complaint } from "@/models/Complaint";
import { Location } from "@/models/Location";
import { Meeting } from "@/models/Meeting";
import { Membership } from "@/models/Membership";
import { Task } from "@/models/Task";
import { User } from "@/models/User";

function isManagerRole(role?: string | null) {
  return role === "manager" || role === "superadmin";
}

function toIsoString(value: unknown) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getTrackedMinutes(checkIn?: Date | null, checkOut?: Date | null) {
  if (!checkIn || !checkOut) {
    return null;
  }

  const start = checkIn.getTime();
  const end = checkOut.getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return null;
  }

  return Math.floor((end - start) / 60000);
}

function getEmploymentTenure(joiningDate: Date | null) {
  if (!joiningDate) {
    return { months: 0, days: 0 };
  }

  const now = new Date();
  const normalizedJoinDate = new Date(joiningDate);
  const anchorDate = new Date(normalizedJoinDate);
  let months = (now.getFullYear() - normalizedJoinDate.getFullYear()) * 12 + (now.getMonth() - normalizedJoinDate.getMonth());

  anchorDate.setMonth(anchorDate.getMonth() + months);
  if (anchorDate > now) {
    months -= 1;
    anchorDate.setMonth(anchorDate.getMonth() - 1);
  }

  const days = Math.max(0, Math.floor((now.getTime() - anchorDate.getTime()) / 86400000));

  return {
    months: Math.max(months, 0),
    days,
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user.locationId || !isManagerRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { userId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }

    await connectDB();

    const employee = await User.findOne({
      _id: userId,
      locationId: session.user.locationId,
      role: "employee",
      isActive: { $ne: false },
    })
      .select("employeeId name designation department joiningDate createdAt phone email")
      .lean();

    if (!employee) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }

    const fullName = employee.name.trim();
    const firstName = fullName.split(" ")[0]?.trim() ?? "";
    const taskNameQueries = [fullName, firstName]
      .filter(Boolean)
      .map((value) => ({ assignedToName: { $regex: escapeRegex(value), $options: "i" } }));
    const complaintNameQueries = [fullName, firstName]
      .filter(Boolean)
      .map((value) => ({ authorLabel: { $regex: escapeRegex(value), $options: "i" } }));

    const [location, attendanceRecords, taskRecords, complaintRecords, meetingRecords] = await Promise.all([
      Location.findById(session.user.locationId).select("requireManagerApproval").lean(),
      Attendance.find({
        locationId: session.user.locationId,
        userId,
      })
        .sort({ date: -1, checkIn: -1, createdAt: -1 })
        .lean(),
      Task.find({
        locationId: session.user.locationId,
        ...(taskNameQueries.length > 0 ? { $or: taskNameQueries } : {}),
      })
        .sort({ deadline: 1, createdAt: -1 })
        .lean(),
      Complaint.find({
        locationId: session.user.locationId,
        isAnonymous: false,
        ...(complaintNameQueries.length > 0 ? { $or: complaintNameQueries } : {}),
      })
        .sort({ createdAt: -1 })
        .lean(),
      Meeting.find({
        locationId: session.user.locationId,
        organizerId: userId,
      })
        .sort({ date: -1, startTime: -1, createdAt: -1 })
        .lean(),
    ]);

    const attendanceCounts: Record<ManagerTrackerStatus, number> = {
      present: 0,
      late: 0,
      remote: 0,
      on_leave: 0,
      absent: 0,
    };
    const requireManagerApproval = location?.requireManagerApproval ?? true;

    const attendanceEntries = attendanceRecords.map((record) => {
      const status = record.status as ManagerTrackerStatus;
      attendanceCounts[status] += 1;
      const trackedMinutes = getTrackedMinutes(record.checkIn, record.checkOut);
      const approvalRequired = requireManagerApproval && (status === "late" || status === "remote");

      return {
        attendanceId: record._id.toString(),
        date: record.date,
        status,
        checkIn: toIsoString(record.checkIn),
        checkOut: toIsoString(record.checkOut),
        note: normalizeTextField(record.note),
        managerApproved: record.managerApproved,
        approvalRequired,
        isEarlyLeave: record.isEarlyLeave,
        earlyLeaveReason: normalizeTextField(record.earlyLeaveReason),
        trackedMinutes,
      };
    });

    const completedWorkingDays = attendanceEntries.filter((entry) => entry.trackedMinutes !== null);
    const totalWorkedMinutes = completedWorkingDays.reduce((sum, entry) => sum + (entry.trackedMinutes ?? 0), 0);
    const mostRecentCheckIn = attendanceEntries.find((entry) => entry.checkIn)?.checkIn ?? null;
    const mostRecentCheckOut = attendanceEntries.find((entry) => entry.checkOut)?.checkOut ?? null;

    const taskEntries = taskRecords.map((record) => ({
      taskId: record._id.toString(),
      title: record.title,
      description: normalizeTextField(record.description),
      priority: record.priority,
      status: record.status,
      deadline: record.deadline,
      assignedToName: record.assignedToName,
      assignedByName: record.assignedByName,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    }));

    const complaintEntries = complaintRecords.map((record) => ({
      complaintId: record._id.toString(),
      title: record.title,
      description: record.description,
      category: record.category,
      status: record.status,
      authorLabel: record.authorLabel,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    }));

    const meetingEntries = meetingRecords.map((record) => ({
      meetingId: record._id.toString(),
      title: record.title,
      date: record.date,
      startTime: record.startTime,
      endTime: record.endTime,
      description: normalizeTextField(record.description),
      meetingLink: normalizeTextField(record.meetingLink),
      organizerName: record.organizerName,
      conflictWithPrayer: record.conflictWithPrayer,
      conflictWithMeeting: record.conflictWithMeeting,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    }));

    const resolvedJoiningDate = employee.joiningDate ?? employee.createdAt ?? null;
    const tenure = getEmploymentTenure(resolvedJoiningDate);

    const payload: EmployeeProfileResponse = {
      employee: {
        userId: employee._id.toString(),
        employeeId: employee.employeeId,
        name: employee.name,
        email: employee.email,
        contactNumber: normalizeTextField(employee.phone),
        department: normalizeTextField(employee.department),
        designation: normalizeTextField(employee.designation),
        joiningDate: resolvedJoiningDate ? new Date(resolvedJoiningDate).toISOString() : null,
      },
      employment: {
        monthsSinceJoined: tenure.months,
        daysSinceJoined: tenure.days,
        totalAttendanceDays: attendanceEntries.length,
        totalAssignedTasks: taskEntries.length,
        totalComplaints: complaintEntries.length,
        totalMeetings: meetingEntries.length,
      },
      attendance: {
        counts: attendanceCounts,
        records: attendanceEntries,
      },
      workingHours: {
        totalMinutes: totalWorkedMinutes,
        averageMinutesPerCompletedDay:
          completedWorkingDays.length > 0 ? Math.round(totalWorkedMinutes / completedWorkingDays.length) : 0,
        completedDays: completedWorkingDays.length,
        mostRecentCheckIn,
        mostRecentCheckOut,
        history: completedWorkingDays.slice(0, 12).map((entry) => ({
          attendanceId: entry.attendanceId,
          date: entry.date,
          checkIn: entry.checkIn,
          checkOut: entry.checkOut,
          totalMinutes: entry.trackedMinutes ?? 0,
        })),
      },
      tasks: {
        total: taskEntries.length,
        open: taskEntries.filter((record) => record.status !== "done").length,
        done: taskEntries.filter((record) => record.status === "done").length,
        blocked: taskEntries.filter((record) => record.status === "blocked").length,
        records: taskEntries,
      },
      complaints: {
        total: complaintEntries.length,
        open: complaintEntries.filter((record) => record.status !== "resolved").length,
        resolved: complaintEntries.filter((record) => record.status === "resolved").length,
        reviewing: complaintEntries.filter((record) => record.status === "reviewing").length,
        records: complaintEntries,
      },
      meetings: {
        total: meetingEntries.length,
        records: meetingEntries,
      },
    };

    return NextResponse.json(payload);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load employee profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user.locationId || !isManagerRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { userId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }

    await connectDB();

    const employee = await User.findOne(
      {
        _id: userId,
        locationId: session.user.locationId,
        role: "employee",
        isActive: { $ne: false },
      })
      .select("_id name email")
      .lean();

    if (!employee) {
      return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    }

    await Promise.all([
      User.findByIdAndUpdate(employee._id, {
        $set: { isActive: false },
        $unset: { locationId: "", organizationId: "", activeMembershipId: "" },
      }),
      Membership.updateMany(
        { userId: employee._id, locationId: session.user.locationId, status: { $ne: "left" } },
        { $set: { status: "left", leftAt: new Date() } },
      ),
    ]);

    return NextResponse.json({
      message: "Employee profile deleted and login access disabled.",
      employee: {
        userId: employee._id.toString(),
        name: employee.name,
        email: employee.email,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to delete employee profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
