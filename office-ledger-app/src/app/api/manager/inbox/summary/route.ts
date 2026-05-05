import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { Attendance } from "@/models/Attendance";
import { Complaint } from "@/models/Complaint";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Membership } from "@/models/Membership";

export async function GET() {
  const auth = await requireManager();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const locationId = auth.context.locationId;
  const [joinRequests, leaveRequests, remotePending, lateItems, complaints, holidayRequests] = await Promise.all([
    Membership.countDocuments({ locationId, status: "pending" }),
    LeaveRequest.countDocuments({ locationId, status: "pending" }),
    Attendance.countDocuments({ locationId, status: "remote", remoteApprovalStatus: "pending" }),
    Attendance.countDocuments({ locationId, status: "late", lateExcuseStatus: { $nin: ["excused", "kept_late"] } }),
    Complaint.countDocuments({ locationId, status: { $in: ["new", "reviewing"] } }),
    HolidayChangeRequest.countDocuments({ locationId, status: "pending" }),
  ]);
  const total = joinRequests + leaveRequests + remotePending + lateItems + complaints + holidayRequests;
  return NextResponse.json({ total, high: remotePending, medium: joinRequests + leaveRequests + lateItems + complaints + holidayRequests, low: 0, sections: { needsDecision: joinRequests + leaveRequests + remotePending + holidayRequests, needsReview: complaints, dailyExceptions: lateItems } });
}
