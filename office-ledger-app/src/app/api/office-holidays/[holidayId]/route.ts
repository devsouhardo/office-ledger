import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { OfficeHoliday } from "@/models/OfficeHoliday";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyActiveWorkspaceMembers, notifyManagers } from "@/lib/notifications";
import { safeErrorMessage } from "@/lib/format";

type RouteContext = { params: Promise<{ holidayId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { holidayId } = await context.params;
    const body = await req.json();
    const date = typeof body.date === "string" ? body.date.trim() : "";
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Office Holiday";
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "A valid holiday date is required." }, { status: 400 });

    const holiday = await OfficeHoliday.findOne({ _id: holidayId, locationId: auth.context.locationId, isActive: true });
    if (!holiday) return NextResponse.json({ error: "Office holiday not found." }, { status: 404 });

    if (auth.context.isSupermanager || auth.context.isSuperadmin) {
      const before = holiday.toObject();
      holiday.date = date;
      holiday.title = title;
      holiday.note = note;
      holiday.updatedByMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
      await holiday.save();
      await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "holiday.edited", targetType: "OfficeHoliday", targetId: holiday._id, before, after: holiday.toObject() });
      await notifyActiveWorkspaceMembers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], sourceType: "office_holiday", sourceId: holiday._id, title: "Office holiday updated", message: `${title} is now marked for ${date}.`, href: "/calendar?tab=holidays" });
      return NextResponse.json({ holiday });
    }

    const request = await HolidayChangeRequest.create({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, holidayId, action: "edit", status: "pending", date, title, note, requestedByMembershipId: auth.context.membershipId });
    await notifyManagers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], ownersOnly: true, sourceType: "holiday_request", sourceId: request._id, title: "Holiday edit approval needed", message: `${auth.session.user.name ?? "A manager"} requested a holiday edit for ${date}.`, href: "/inbox" });
    return NextResponse.json({ request, status: "pending" }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update office holiday.") }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { holidayId } = await context.params;
    const holiday = await OfficeHoliday.findOne({ _id: holidayId, locationId: auth.context.locationId, isActive: true });
    if (!holiday) return NextResponse.json({ error: "Office holiday not found." }, { status: 404 });

    if (auth.context.isSupermanager || auth.context.isSuperadmin) {
      holiday.isActive = false;
      holiday.removedAt = new Date();
      holiday.removedByMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
      await holiday.save();
      await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "holiday.removed", targetType: "OfficeHoliday", targetId: holiday._id, after: holiday.toObject() });
      await notifyActiveWorkspaceMembers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], sourceType: "office_holiday", sourceId: holiday._id, title: "Office holiday removed", message: `${holiday.title} on ${holiday.date} was removed.`, href: "/calendar?tab=holidays" });
      return NextResponse.json({ holiday });
    }

    const request = await HolidayChangeRequest.create({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, holidayId, action: "remove", status: "pending", date: holiday.date, title: holiday.title, note: holiday.note, requestedByMembershipId: auth.context.membershipId });
    await notifyManagers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], ownersOnly: true, sourceType: "holiday_request", sourceId: request._id, title: "Holiday removal approval needed", message: `${auth.session.user.name ?? "A manager"} requested removing ${holiday.title} on ${holiday.date}.`, href: "/inbox" });
    return NextResponse.json({ request, status: "pending" }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to remove office holiday.") }, { status: 500 });
  }
}
