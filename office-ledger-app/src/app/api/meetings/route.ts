import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
import { Meeting } from "@/models/Meeting";
import { notifyActiveWorkspaceMembers } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit-log";
import { safeErrorMessage } from "@/lib/format";

function toMinutes(value: string) { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; }

type MeetingLike = { _id: unknown; title: string; date: string; startTime: string; endTime: string; description?: string | null; meetingLink?: string | null; organizerId: { toString(): string }; organizerName: string; conflictWithPrayer: boolean; conflictWithMeeting: boolean; status?: string; cancelledAt?: Date | string | null; cancelledByMembershipId?: { toString(): string } | null };
function serializeMeeting(record: MeetingLike) {
  return {
    id: record._id?.toString(),
    title: record.title,
    date: record.date,
    startTime: record.startTime,
    endTime: record.endTime,
    description: record.description ?? "",
    meetingLink: record.meetingLink ?? undefined,
    organizerId: record.organizerId.toString(),
    organizerName: record.organizerName,
    conflictWithPrayer: record.conflictWithPrayer,
    conflictWithMeeting: record.conflictWithMeeting,
    status: record.status ?? "scheduled",
    cancelledAt: record.cancelledAt ? new Date(record.cancelledAt).toISOString() : null,
    cancelledByMembershipId: record.cancelledByMembershipId?.toString?.() ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ meetings: [] }, { status: auth.status });

    const { searchParams } = new URL(req.url);
    const meetingStatus = searchParams.get("status") === "cancelled" ? "cancelled" : "active";
    const isManager = auth.context.role === "manager" || auth.context.isSuperadmin;

    if (meetingStatus === "cancelled" && !isManager) {
      return NextResponse.json({ error: "Only managers can view cancelled meetings." }, { status: 403 });
    }

    const records = await Meeting.find({
      locationId: auth.context.locationId,
      ...(meetingStatus === "cancelled" ? { status: "cancelled" } : { status: { $ne: "cancelled" } }),
    }).sort(meetingStatus === "cancelled" ? { cancelledAt: -1, date: -1, startTime: 1 } : { date: 1, startTime: 1 }).limit(500);

    return NextResponse.json({ meetings: records.map(serializeMeeting) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load meetings.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { title, date, startTime, endTime, description, meetingLink, conflictWithPrayer } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedDate = typeof date === "string" ? date.trim() : "";
    const normalizedStartTime = typeof startTime === "string" ? startTime.trim() : "";
    const normalizedEndTime = typeof endTime === "string" ? endTime.trim() : "";
    const normalizedDescription = typeof description === "string" ? description.trim() : "";
    const normalizedMeetingLink = typeof meetingLink === "string" ? meetingLink.trim() : "";
    if (!normalizedTitle || !normalizedDate || !normalizedStartTime || !normalizedEndTime) return NextResponse.json({ error: "Meeting title, date, start time, and end time are required." }, { status: 400 });
    if (toMinutes(normalizedEndTime) <= toMinutes(normalizedStartTime)) return NextResponse.json({ error: "End time must be later than start time." }, { status: 400 });
    if (normalizedMeetingLink && !/^https?:\/\//i.test(normalizedMeetingLink)) return NextResponse.json({ error: "Meeting link must start with http:// or https://." }, { status: 400 });

    const overlappingMeeting = await Meeting.findOne({ locationId: auth.context.locationId, status: { $ne: "cancelled" }, date: normalizedDate, startTime: { $lt: normalizedEndTime }, endTime: { $gt: normalizedStartTime } }).select("_id");
    const record = await Meeting.create({ locationId: auth.context.locationId, title: normalizedTitle, date: normalizedDate, startTime: normalizedStartTime, endTime: normalizedEndTime, description: normalizedDescription || undefined, meetingLink: normalizedMeetingLink || undefined, organizerId: auth.session.user.id, organizerName: auth.session.user.name ?? "Workspace user", organizerMembershipId: auth.context.membershipId, conflictWithPrayer: Boolean(conflictWithPrayer), conflictWithMeeting: Boolean(overlappingMeeting), status: "scheduled" });

    await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "meeting.created", targetType: "Meeting", targetId: record._id, after: serializeMeeting(record) });
    await notifyActiveWorkspaceMembers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], sourceType: "meeting", sourceId: record._id, title: "New meeting scheduled", message: `${normalizedTitle} is scheduled for ${normalizedDate} at ${normalizedStartTime}.`, href: "/calendar" });
    return NextResponse.json({ meeting: serializeMeeting(record) }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create meeting.") }, { status: 500 });
  }
}
