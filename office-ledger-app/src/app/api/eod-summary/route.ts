import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { Attendance } from "@/models/Attendance";
import { Complaint } from "@/models/Complaint";
import { EODSummary } from "@/models/EODSummary";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Meeting } from "@/models/Meeting";
import { Membership } from "@/models/Membership";
import { OfficeHoliday } from "@/models/OfficeHoliday";
import { Task } from "@/models/Task";
import { safeErrorMessage } from "@/lib/format";
import { writeAuditLog } from "@/lib/audit-log";

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function buildSnapshot(locationId: string, date: string) {
  const [expectedCount, attendance, approvedLeave, openTasks, openComplaints, meetings, holidays] = await Promise.all([
    Membership.countDocuments({ locationId, status: "active", isSupermanager: { $ne: true } }),
    Attendance.find({ locationId, date }).lean(),
    LeaveRequest.countDocuments({ locationId, status: "approved", requestKind: "full_day_leave", startDate: { $lte: date }, endDate: { $gte: date } }),
    Task.countDocuments({ locationId, archivedAt: { $exists: false }, status: { $ne: "done" } }),
    Complaint.countDocuments({ locationId, status: { $ne: "resolved" } }),
    Meeting.countDocuments({ locationId, date, status: { $ne: "cancelled" } }),
    OfficeHoliday.countDocuments({ locationId, date, isActive: true }),
  ]);
  const presentCount = attendance.filter((item) => item.status === "present").length;
  const lateCount = attendance.filter((item) => item.status === "late").length;
  const remoteCount = attendance.filter((item) => item.status === "remote" && item.remoteApprovalStatus !== "rejected").length;
  const absentCount = Math.max(0, expectedCount - presentCount - lateCount - remoteCount - approvedLeave);
  return { expectedCount, presentCount, lateCount, remoteCount, approvedLeave, absentCount, openTaskCount: openTasks, openComplaintCount: openComplaints, meetingCount: meetings, holidayCount: holidays };
}

export async function GET(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const url = new URL(req.url);
    const date = url.searchParams.get("date") || todayKey();
    const finalized = await EODSummary.findOne({ locationId: auth.context.locationId, date }).lean();
    if (finalized) {
      return NextResponse.json({ mode: "finalized", date, summary: { ...finalized.snapshot, managerNote: finalized.managerNote ?? "", finalizedAt: finalized.finalizedAt.toISOString(), id: finalized._id.toString() } });
    }
    const snapshot = await buildSnapshot(auth.context.locationId!, date);
    return NextResponse.json({ mode: "live", date, summary: snapshot });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load EOD summary.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await req.json();
    const date = typeof body.date === "string" && body.date.trim() ? body.date.trim() : todayKey();
    const managerNote = typeof body.managerNote === "string" ? body.managerNote.trim() : "";
    const existing = await EODSummary.findOne({ locationId: auth.context.locationId, date }).lean();
    if (existing) return NextResponse.json({ error: "This EOD summary has already been finalized." }, { status: 409 });
    const snapshot = await buildSnapshot(auth.context.locationId!, date);
    const created = await EODSummary.create({
      organizationId: new mongoose.Types.ObjectId(auth.context.organizationId!),
      locationId: new mongoose.Types.ObjectId(auth.context.locationId!),
      date,
      snapshot,
      managerNote,
      finalizedByMembershipId: new mongoose.Types.ObjectId(auth.context.membershipId!),
      finalizedAt: new Date(),
    });
    await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "eod.finalized", targetType: "EODSummary", targetId: created._id, after: created.toObject(), note: managerNote });
    return NextResponse.json({ mode: "finalized", date, summary: { ...snapshot, managerNote, finalizedAt: created.finalizedAt.toISOString(), id: created._id.toString() } }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to finalize EOD summary.") }, { status: 500 });
  }
}
