import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireManager, requireOrganizationOwner } from "@/lib/membership-context";
import { escapeRegex, normalizeTextField, type EmployeeProfileResponse, type ManagerTrackerStatus } from "@/lib/manager-reporting";
import { Attendance } from "@/models/Attendance";
import { Complaint } from "@/models/Complaint";
import { Location } from "@/models/Location";
import { Meeting } from "@/models/Meeting";
import { Membership } from "@/models/Membership";
import { Task } from "@/models/Task";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyMemberships } from "@/lib/notifications";

function toIsoString(value: unknown) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getTrackedMinutes(checkIn?: Date | null, checkOut?: Date | null) {
  if (!checkIn || !checkOut) return null;
  const start = checkIn.getTime();
  const end = checkOut.getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return Math.floor((end - start) / 60000);
}

function getEmploymentTenure(joiningDate: Date | null) {
  if (!joiningDate) return { months: 0, days: 0 };
  const now = new Date();
  const normalizedJoinDate = new Date(joiningDate);
  const anchorDate = new Date(normalizedJoinDate);
  let months = (now.getFullYear() - normalizedJoinDate.getFullYear()) * 12 + (now.getMonth() - normalizedJoinDate.getMonth());
  anchorDate.setMonth(anchorDate.getMonth() + months);
  if (anchorDate > now) { months -= 1; anchorDate.setMonth(anchorDate.getMonth() - 1); }
  const days = Math.max(0, Math.floor((now.getTime() - anchorDate.getTime()) / 86400000));
  return { months: Math.max(months, 0), days };
}

type RouteContext = { params: Promise<{ userId: string }> };

async function resolveTarget(id: string, locationId: string) {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const byMembership = await Membership.findOne({ _id: id, locationId }).lean();
  if (byMembership) return byMembership;
  return Membership.findOne({ userId: id, locationId, status: { $in: ["active", "pending", "rejected", "deactivated"] } }).sort({ status: 1, updatedAt: -1 }).lean();
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { userId } = await context.params;
    const membership = await resolveTarget(userId, auth.context.locationId!);
    if (!membership) return NextResponse.json({ error: "Member not found." }, { status: 404 });

    const employee = await User.findById(membership.userId).select("name email phone createdAt").lean();
    if (!employee) return NextResponse.json({ error: "Member user account not found." }, { status: 404 });

    const fullName = employee.name.trim();
    const firstName = fullName.split(" ")[0]?.trim() ?? "";
    const taskNameQueries = [fullName, firstName].filter(Boolean).map((value) => ({ assignedToName: { $regex: escapeRegex(value), $options: "i" } }));
    const complaintNameQueries = [fullName, firstName].filter(Boolean).map((value) => ({ authorLabel: { $regex: escapeRegex(value), $options: "i" } }));

    const [location, attendanceRecords, taskRecords, complaintRecords, meetingRecords] = await Promise.all([
      Location.findById(auth.context.locationId).select("requireManagerApproval").lean(),
      Attendance.find({ locationId: auth.context.locationId, $or: [{ membershipId: membership._id }, { userId: membership.userId }] }).sort({ date: -1, checkIn: -1, createdAt: -1 }).lean(),
      Task.find({ locationId: auth.context.locationId, archivedAt: { $exists: false }, $or: [{ assignedToMembershipId: membership._id }, ...(taskNameQueries.length > 0 ? taskNameQueries : [])] }).sort({ deadline: 1, createdAt: -1 }).lean(),
      Complaint.find({ locationId: auth.context.locationId, isAnonymous: false, $or: [{ reporterMembershipId: membership._id }, ...(complaintNameQueries.length > 0 ? complaintNameQueries : [])] }).sort({ createdAt: -1 }).lean(),
      Meeting.find({ locationId: auth.context.locationId, status: { $ne: "cancelled" }, $or: [{ organizerMembershipId: membership._id }, { attendeeMembershipIds: membership._id }, { organizerId: membership.userId }] }).sort({ date: -1, startTime: -1, createdAt: -1 }).lean(),
    ]);

    const attendanceCounts: Record<ManagerTrackerStatus, number> = { present: 0, late: 0, remote: 0, on_leave: 0, absent: 0 };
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

    const taskEntries = taskRecords.map((record) => ({ taskId: record._id.toString(), title: record.title, description: normalizeTextField(record.description), priority: record.priority, status: record.status, deadline: record.deadline, assignedToName: record.assignedToName, assignedByName: record.assignedByName, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString() }));
    const complaintEntries = complaintRecords.map((record) => ({ complaintId: record._id.toString(), title: record.title, description: record.description, category: record.category, status: record.status, authorLabel: record.authorLabel, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString() }));
    const meetingEntries = meetingRecords.map((record) => ({ meetingId: record._id.toString(), title: record.title, date: record.date, startTime: record.startTime, endTime: record.endTime, description: normalizeTextField(record.description), meetingLink: normalizeTextField(record.meetingLink), organizerName: record.organizerName, conflictWithPrayer: record.conflictWithPrayer, conflictWithMeeting: record.conflictWithMeeting, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString() }));

    const resolvedJoiningDate = membership.joiningDate ?? employee.createdAt ?? null;
    const tenure = getEmploymentTenure(resolvedJoiningDate);
    const payload: EmployeeProfileResponse = {
      employee: {
        userId: employee._id.toString(),
        membershipId: membership._id.toString(),
        employeeId: membership.employeeId || "—",
        name: employee.name,
        email: employee.email,
        contactNumber: normalizeTextField(employee.phone),
        department: normalizeTextField(membership.department),
        designation: normalizeTextField(membership.designation),
        joiningDate: resolvedJoiningDate ? new Date(resolvedJoiningDate).toISOString() : null,
        role: membership.role,
        status: membership.status,
        isSupermanager: Boolean(membership.isSupermanager),
      },
      employment: { monthsSinceJoined: tenure.months, daysSinceJoined: tenure.days, totalAttendanceDays: attendanceEntries.length, totalAssignedTasks: taskEntries.length, totalComplaints: complaintEntries.length, totalMeetings: meetingEntries.length },
      attendance: { counts: attendanceCounts, records: attendanceEntries },
      workingHours: { totalMinutes: totalWorkedMinutes, averageMinutesPerCompletedDay: completedWorkingDays.length > 0 ? Math.round(totalWorkedMinutes / completedWorkingDays.length) : 0, completedDays: completedWorkingDays.length, mostRecentCheckIn, mostRecentCheckOut, history: completedWorkingDays.slice(0, 12).map((entry) => ({ attendanceId: entry.attendanceId, date: entry.date, checkIn: entry.checkIn, checkOut: entry.checkOut, totalMinutes: entry.trackedMinutes ?? 0 })) },
      tasks: { total: taskEntries.length, open: taskEntries.filter((record) => record.status !== "done").length, done: taskEntries.filter((record) => record.status === "done").length, blocked: taskEntries.filter((record) => record.status === "blocked").length, records: taskEntries },
      complaints: { total: complaintEntries.length, open: complaintEntries.filter((record) => record.status !== "resolved").length, resolved: complaintEntries.filter((record) => record.status === "resolved").length, reviewing: complaintEntries.filter((record) => record.status === "reviewing").length, records: complaintEntries },
      meetings: { total: meetingEntries.length, records: meetingEntries },
    };
    return NextResponse.json(payload);
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load employee profile.") }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const auth = await requireOrganizationOwner();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { userId } = await context.params;
    const membership = await Membership.findOne({
      ...(mongoose.Types.ObjectId.isValid(userId) ? { $or: [{ _id: userId }, { userId }] } : { _id: null }),
      locationId: auth.context.locationId,
    });
    if (!membership) return NextResponse.json({ error: "Member not found." }, { status: 404 });
    if (membership.status !== "active") {
      return NextResponse.json({ error: "Only active members can be deactivated." }, { status: 400 });
    }
    if (membership.role === "manager" && membership.isSupermanager) {
      const otherOwners = await Membership.countDocuments({
        organizationId: membership.organizationId,
        role: "manager",
        isSupermanager: true,
        status: "active",
        _id: { $ne: membership._id },
      });
      if (otherOwners === 0) {
        return NextResponse.json({ error: "At least one organization owner must remain active." }, { status: 400 });
      }
    }
    const before = membership.toObject();
    membership.status = "deactivated";
    membership.deactivatedAt = new Date();
    membership.deactivatedByMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
    membership.deactivationReason = "Member deactivated";
    await membership.save();
    await User.updateOne({ _id: membership.userId, activeMembershipId: membership._id }, { $unset: { activeMembershipId: "" } });
    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "membership.deactivate",
      targetType: "Membership",
      targetId: membership._id,
      before,
      after: membership.toObject(),
    });
    await notifyMemberships({
      organizationId: membership.organizationId,
      locationId: membership.locationId,
      recipientMembershipIds: [membership._id],
      sourceType: "membership",
      sourceId: membership._id,
      title: "Membership deactivated",
      message: "Your organization access was deactivated.",
      href: "/setup-office",
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to deactivate member.") }, { status: 500 });
  }
}
