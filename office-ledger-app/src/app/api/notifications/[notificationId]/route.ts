import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireActiveMembership } from "@/lib/membership-context";
import { Notification } from "@/models/Notification";
import { safeErrorMessage } from "@/lib/format";

type RouteContext = { params: Promise<{ notificationId: string }> };

export async function PATCH(_req: Request, context: RouteContext) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { notificationId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(notificationId)) return NextResponse.json({ error: "Notification id is invalid." }, { status: 400 });
    const notification = await Notification.findOneAndUpdate(
      { _id: notificationId, recipientMembershipId: auth.context.membershipId },
      { status: "read" },
      { new: true },
    );
    if (!notification) return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update notification.") }, { status: 500 });
  }
}
