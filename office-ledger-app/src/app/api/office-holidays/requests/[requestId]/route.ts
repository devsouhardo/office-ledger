import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireOrganizationOwner } from "@/lib/membership-context";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { OfficeHoliday } from "@/models/OfficeHoliday";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyActiveWorkspaceMembers } from "@/lib/notifications";
import { safeErrorMessage } from "@/lib/format";

type RouteContext = { params: Promise<{ requestId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireOrganizationOwner();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { requestId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(requestId)) return NextResponse.json({ error: "Request id is invalid." }, { status: 400 });
    const body = await req.json();
    const decision = body.decision === "reject" ? "reject" : "approve";
    const reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.trim() : "";

    const request = await HolidayChangeRequest.findOne({ _id: requestId, locationId: auth.context.locationId, status: "pending" });
    if (!request) return NextResponse.json({ error: "Holiday request not found or already handled." }, { status: 404 });

    request.status = decision === "approve" ? "approved" : "rejected";
    request.reviewedByMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
    request.reviewedAt = new Date();
    request.reviewNote = reviewNote;
    await request.save();

    let holiday = null;
    if (decision === "approve") {
      if (request.action === "remove" && request.holidayId) {
        holiday = await OfficeHoliday.findOneAndUpdate(
          { _id: request.holidayId, locationId: auth.context.locationId },
          { isActive: false, removedAt: new Date(), removedByMembershipId: auth.context.membershipId },
          { new: true },
        );
      } else {
        const holidayFilter = request.holidayId
          ? { _id: request.holidayId, locationId: auth.context.locationId }
          : { locationId: auth.context.locationId, date: request.date };
        holiday = await OfficeHoliday.findOneAndUpdate(
          holidayFilter,
          {
            organizationId: auth.context.organizationId,
            locationId: auth.context.locationId,
            date: request.date,
            title: request.title,
            note: request.note,
            isActive: true,
            updatedByMembershipId: auth.context.membershipId,
            createdByMembershipId: request.requestedByMembershipId,
            removedAt: undefined,
            removedByMembershipId: undefined,
          },
          { new: true, upsert: true, setDefaultsOnInsert: true },
        );
      }

      await notifyActiveWorkspaceMembers({
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
        excludeMembershipIds: [auth.context.membershipId],
        sourceType: "office_holiday",
        sourceId: holiday?._id ?? request._id,
        title: request.action === "remove" ? "Office holiday removed" : "Office holiday approved",
        message: request.action === "remove" ? `${request.title} on ${request.date} was removed.` : `${request.title} was approved for ${request.date}.`,
        href: "/calendar?tab=holidays",
      });
    }

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: `holiday_request.${request.status}`,
      targetType: "HolidayChangeRequest",
      targetId: request._id,
      after: request.toObject(),
      note: reviewNote,
    });

    return NextResponse.json({ request, holiday });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to review holiday request.") }, { status: 500 });
  }
}
