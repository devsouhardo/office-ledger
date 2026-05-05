import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { Attendance } from "@/models/Attendance";
import { Complaint } from "@/models/Complaint";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";

export async function GET() {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const locationId = auth.context.locationId;
    const [pendingMembers, leaveRequests, remotePending, lateItems, complaints, holidayRequests] = await Promise.all([
      Membership.find({ locationId, status: "pending" }).sort({ createdAt: -1 }).lean(),
      LeaveRequest.find({ locationId, status: "pending" }).sort({ createdAt: -1 }).lean(),
      Attendance.find({ locationId, status: "remote", remoteApprovalStatus: "pending" }).sort({ date: -1 }).lean(),
      Attendance.find({ locationId, status: "late", lateExcuseStatus: { $nin: ["excused", "kept_late"] } }).sort({ date: -1 }).lean(),
      Complaint.find({ locationId, status: { $in: ["new", "reviewing"] } }).sort({ createdAt: -1 }).lean(),
      HolidayChangeRequest.find({ locationId, status: "pending" }).sort({ createdAt: -1 }).lean(),
    ]);
    const users = await User.find({ _id: { $in: pendingMembers.map((m) => m.userId) } }).select("name email phone").lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    return NextResponse.json({
      needsDecision: [
        ...pendingMembers.map((m) => ({ id: m._id.toString(), sourceType: "membership", title: "Pending join request", priority: "Medium", sourceHref: "/employees?tab=pending", member: { name: userMap.get(m.userId.toString())?.name ?? "Unknown", email: userMap.get(m.userId.toString())?.email ?? "", employeeId: m.employeeId ?? "", department: m.department ?? "", designation: m.designation ?? "" } })),
        ...leaveRequests.map((r) => ({ id: r._id.toString(), sourceType: "leave_request", title: r.requestKind === "half_day_request" ? "Half-day request" : "Full-day leave request", priority: "Medium", sourceHref: "/leave-requests" })),
        ...remotePending.map((r) => ({ id: r._id.toString(), sourceType: "attendance_remote", title: `${r.userName} requested remote work`, priority: "High", sourceHref: "/attendance-tracker" })),
        ...holidayRequests.map((r) => ({ id: r._id.toString(), sourceType: "holiday_request", title: `Holiday ${r.action} request`, priority: "Medium", sourceHref: "/calendar?tab=holidays", meta: `${r.title} · ${r.date}` })),
      ],
      needsReview: complaints.map((c) => ({ id: c._id.toString(), sourceType: "complaint", title: c.title, priority: c.status === "new" ? "Medium" : "Low", sourceHref: "/complaints" })),
      dailyExceptions: lateItems.map((a) => ({ id: a._id.toString(), sourceType: "attendance_late", title: `${a.userName} checked in late`, priority: "Medium", sourceHref: "/attendance-tracker", meta: a.lateReason || a.note ? "Reason submitted" : "No reason submitted" })),
    });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load inbox.") }, { status: 500 });
  }
}
