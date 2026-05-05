import { NextResponse } from "next/server";
import { requireActiveMembership } from "@/lib/membership-context";
import { Notification } from "@/models/Notification";
import { safeErrorMessage } from "@/lib/format";

function serialize(notification: { _id: unknown; title: string; message: string; href?: string; status: string; sourceType: string; createdAt: Date }) {
  return {
    id: notification._id?.toString(),
    title: notification.title,
    message: notification.message,
    href: notification.href ?? null,
    status: notification.status,
    sourceType: notification.sourceType,
    createdAt: notification.createdAt?.toISOString?.() ?? String(notification.createdAt),
  };
}

export async function GET() {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientMembershipId: auth.context.membershipId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Notification.countDocuments({ recipientMembershipId: auth.context.membershipId, status: "unread" }),
    ]);

    return NextResponse.json({
      notifications: notifications.map(serialize),
      unreadCount,
    });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load notifications.") }, { status: 500 });
  }
}

export async function PATCH() {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    await Notification.updateMany({ recipientMembershipId: auth.context.membershipId, status: "unread" }, { status: "read" });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update notifications.") }, { status: 500 });
  }
}
