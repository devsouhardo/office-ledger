import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
import { countWorkingDays, getTodayInTimezone } from "@/lib/workspace-policy";
import { Attendance } from "@/models/Attendance";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Location } from "@/models/Location";
import { OfficeHoliday } from "@/models/OfficeHoliday";
import { safeErrorMessage } from "@/lib/format";
import { notifyManagers } from "@/lib/notifications";

async function getHolidayDates(locationId: string, startDate: string, endDate: string) {
  const holidays = await OfficeHoliday.find({ locationId, isActive: true, date: { $gte: startDate, $lte: endDate } }).select("date").lean();
  return holidays.map((holiday) => holiday.date);
}

async function calculateUsedLeave(membershipId: string, leaveType: "sick" | "casual", year: string) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const requests = await LeaveRequest.find({ membershipId, requestKind: "full_day_leave", leaveType, status: { $in: ["approved", "pending"] }, startDate: { $lte: end }, endDate: { $gte: start } }).select("requestedDays").lean();
  return requests.reduce((total, request) => total + (request.requestedDays || 0), 0);
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const scope = url.searchParams.get("scope");
    if (scope === "workspace") {
      const auth = await requireManager();
      if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
      const requests = await LeaveRequest.find({ locationId: auth.context.locationId }).sort({ createdAt: -1 }).limit(250).lean();
      return NextResponse.json({ leaveRequests: requests });
    }

    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const requests = await LeaveRequest.find({ membershipId: auth.context.membershipId }).sort({ createdAt: -1 }).limit(250).lean();
    return NextResponse.json({ leaveRequests: requests });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load leave requests.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (auth.context.role !== "employee") return NextResponse.json({ error: "Only employees submit leave and half-day requests for now." }, { status: 403 });

    const body = await req.json();
    const requestKind = body.requestKind === "half_day_request" ? "half_day_request" : "full_day_leave";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!reason) return NextResponse.json({ error: "Reason is required." }, { status: 400 });

    const location = await Location.findById(auth.context.locationId).lean();
    if (!location) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
    const today = getTodayInTimezone(location.timezone ?? "UTC");

    const retroLimit = new Date(`${today}T00:00:00`);
    retroLimit.setDate(retroLimit.getDate() - 15);

    if (requestKind === "half_day_request") {
      const date = String(body.date ?? "").trim();
      const halfDayPeriod = body.halfDayPeriod === "second_half" ? "second_half" : "first_half";
      if (!date) return NextResponse.json({ error: "Date is required." }, { status: 400 });
      if (date < retroLimit.toISOString().slice(0, 10)) return NextResponse.json({ error: "Retroactive half-day requests are allowed only within 15 days." }, { status: 400 });
      const duplicate = await LeaveRequest.findOne({ membershipId: auth.context.membershipId, requestKind: "half_day_request", date, status: { $in: ["pending", "approved"] } }).select("_id").lean();
      if (duplicate) return NextResponse.json({ error: "Only one half-day request is allowed for a date." }, { status: 400 });
      const fullDayConflict = await LeaveRequest.findOne({ membershipId: auth.context.membershipId, requestKind: "full_day_leave", status: { $in: ["pending", "approved"] }, startDate: { $lte: date }, endDate: { $gte: date } }).select("_id").lean();
      if (fullDayConflict) return NextResponse.json({ error: "A full-day leave request already covers this date." }, { status: 400 });
      const created = await LeaveRequest.create({
        membershipId: auth.context.membershipId,
        userId: auth.session.user.id,
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
        requestKind,
        date,
        halfDayPeriod,
        requestedDays: 0.5,
        affectsLeaveBalance: false,
        reason,
        status: "pending",
        isRetroactive: date < today,
      });
      await notifyManagers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, sourceType: "leave_request", sourceId: created._id, title: "Half-day request submitted", message: `${auth.session.user.name ?? "An employee"} submitted a half-day request for ${date}.`, href: "/inbox" });
      return NextResponse.json({ leaveRequest: created }, { status: 201 });
    }

    const leaveType = body.leaveType === "casual" ? "casual" : body.leaveType === "sick" ? "sick" : null;
    const startDate = String(body.startDate ?? "").trim();
    const endDate = String(body.endDate ?? "").trim();
    if (!leaveType || !startDate || !endDate || endDate < startDate) return NextResponse.json({ error: "Valid leave type and date range are required." }, { status: 400 });
    if (endDate < retroLimit.toISOString().slice(0, 10)) return NextResponse.json({ error: "Retroactive leave requests are allowed only within 15 days." }, { status: 400 });
    const halfDayConflict = await LeaveRequest.findOne({ membershipId: auth.context.membershipId, requestKind: "half_day_request", status: { $in: ["pending", "approved"] }, date: { $gte: startDate, $lte: endDate } }).select("_id").lean();
    if (halfDayConflict) return NextResponse.json({ error: "A half-day request already exists in this range." }, { status: 400 });
    const attendanceConflict = await Attendance.findOne({ membershipId: auth.context.membershipId, date: { $gte: startDate, $lte: endDate } }).select("_id").lean();
    if (attendanceConflict) return NextResponse.json({ error: "Leave cannot be requested for dates that already have attendance records." }, { status: 400 });
    const holidayDates = await getHolidayDates(auth.context.locationId!, startDate, endDate);
    const requestedDays = countWorkingDays({ startDate, endDate, weekendDays: location.weekendDays, timezone: location.timezone, officeHolidayDates: holidayDates });
    if (requestedDays <= 0) return NextResponse.json({ error: "Leave request must include at least one working day." }, { status: 400 });
    const year = startDate.slice(0, 4);
    const allowance = leaveType === "sick" ? location.paidSickLeavesPerYear ?? 0 : location.paidCasualLeavesPerYear ?? 0;
    const used = await calculateUsedLeave(auth.context.membershipId!, leaveType, year);
    if (used + requestedDays > allowance) return NextResponse.json({ error: `This request exceeds the available ${leaveType} leave balance.` }, { status: 400 });
    const overlap = await LeaveRequest.findOne({ membershipId: auth.context.membershipId, requestKind: "full_day_leave", status: { $in: ["pending", "approved"] }, startDate: { $lte: endDate }, endDate: { $gte: startDate } }).select("_id").lean();
    if (overlap) return NextResponse.json({ error: "You already have a leave request covering these dates." }, { status: 400 });

    const created = await LeaveRequest.create({
      membershipId: auth.context.membershipId,
      userId: auth.session.user.id,
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      requestKind,
      leaveType,
      startDate,
      endDate,
      requestedDays,
      affectsLeaveBalance: true,
      reason,
      status: "pending",
      isRetroactive: endDate < today,
    });
    await notifyManagers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, sourceType: "leave_request", sourceId: created._id, title: "Leave request submitted", message: `${auth.session.user.name ?? "An employee"} submitted ${leaveType} leave from ${startDate} to ${endDate}.`, href: "/inbox" });
    return NextResponse.json({ leaveRequest: created }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to submit request.") }, { status: 500 });
  }
}
