import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { LeaveRequest } from "@/models/LeaveRequest";
import { safeErrorMessage } from "@/lib/format";
import { notifyMemberships } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit-log";

type RouteContext = { params: Promise<{ requestId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { requestId } = await context.params;
    const body = await req.json();
    const action = body.action === "approve" ? "approve" : body.action === "reject" ? "reject" : null;
    const note = typeof body.reviewNote === "string" ? body.reviewNote.trim() : "";
    if (!action) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 });
    if (action === "reject" && !note) return NextResponse.json({ error: "A rejection note is required." }, { status: 400 });

    const leaveRequest = await LeaveRequest.findOne({ _id: requestId, locationId: auth.context.locationId });
    if (!leaveRequest) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    if (leaveRequest.status !== "pending") return NextResponse.json({ error: "This request has already been handled." }, { status: 409 });

    leaveRequest.status = action === "approve" ? "approved" : "rejected";
    leaveRequest.reviewedByMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
    leaveRequest.reviewedAt = new Date();
    leaveRequest.reviewNote = note || undefined;
    await leaveRequest.save();
    await notifyMemberships({ organizationId: leaveRequest.organizationId, locationId: leaveRequest.locationId, recipientMembershipIds: [leaveRequest.membershipId], sourceType: "leave_request", sourceId: leaveRequest._id, title: action === "approve" ? "Leave request approved" : "Leave request rejected", message: action === "approve" ? "Your request was approved." : `Your request was rejected. ${note}`, href: "/leave-requests" });
    await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: `leave_request.${leaveRequest.status}`, targetType: "LeaveRequest", targetId: leaveRequest._id, after: leaveRequest.toObject(), note });
    return NextResponse.json({ leaveRequest });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to review request.") }, { status: 500 });
  }
}
