import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { Meeting } from "@/models/Meeting";
import { notifyActiveWorkspaceMembers } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit-log";
import { safeErrorMessage } from "@/lib/format";

function toMinutes(value: string) { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; }
type MeetingLike = { _id: unknown; title: string; date: string; startTime: string; endTime: string; description?: string | null; meetingLink?: string | null; organizerId: { toString(): string }; organizerName: string; conflictWithPrayer: boolean; conflictWithMeeting: boolean; status?: string; cancelledAt?: Date | string | null; cancelledByMembershipId?: { toString(): string } | null };
function serializeMeeting(record: MeetingLike) { return { id: record._id?.toString(), title: record.title, date: record.date, startTime: record.startTime, endTime: record.endTime, description: record.description ?? "", meetingLink: record.meetingLink ?? undefined, organizerId: record.organizerId.toString(), organizerName: record.organizerName, conflictWithPrayer: record.conflictWithPrayer, conflictWithMeeting: record.conflictWithMeeting, status: record.status ?? "scheduled", cancelledAt: record.cancelledAt ? new Date(record.cancelledAt).toISOString() : null, cancelledByMembershipId: record.cancelledByMembershipId?.toString?.() ?? null }; }

type RouteContext = { params: Promise<{ meetingId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { meetingId } = await context.params;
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
    const before = await Meeting.findOne({ _id: meetingId, locationId: auth.context.locationId }).lean();
    const overlappingMeeting = await Meeting.findOne({ _id: { $ne: meetingId }, locationId: auth.context.locationId, status: { $ne: "cancelled" }, date: normalizedDate, startTime: { $lt: normalizedEndTime }, endTime: { $gt: normalizedStartTime } }).select("_id");
    const record = await Meeting.findOneAndUpdate({ _id: meetingId, locationId: auth.context.locationId }, { title: normalizedTitle, date: normalizedDate, startTime: normalizedStartTime, endTime: normalizedEndTime, description: normalizedDescription || undefined, meetingLink: normalizedMeetingLink || undefined, conflictWithPrayer: Boolean(conflictWithPrayer), conflictWithMeeting: Boolean(overlappingMeeting), updatedByMembershipId: auth.context.membershipId }, { new: true });
    if (!record) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "meeting.updated", targetType: "Meeting", targetId: record._id, before, after: serializeMeeting(record) });
    await notifyActiveWorkspaceMembers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], sourceType: "meeting", sourceId: record._id, title: "Meeting updated", message: `${normalizedTitle} was updated for ${normalizedDate}.`, href: "/calendar" });
    return NextResponse.json({ meeting: serializeMeeting(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update meeting.") }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { meetingId } = await context.params;
    const record = await Meeting.findOneAndUpdate({ _id: meetingId, locationId: auth.context.locationId, status: { $ne: "cancelled" } }, { status: "cancelled", cancelledAt: new Date(), cancelledByMembershipId: auth.context.membershipId }, { new: true });
    if (!record) return NextResponse.json({ error: "Meeting not found or already cancelled." }, { status: 404 });
    await writeAuditLog({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, actorMembershipId: auth.context.membershipId, actorUserId: auth.session.user.id, action: "meeting.cancelled", targetType: "Meeting", targetId: record._id, after: serializeMeeting(record) });
    await notifyActiveWorkspaceMembers({ organizationId: auth.context.organizationId, locationId: auth.context.locationId, excludeMembershipIds: [auth.context.membershipId], sourceType: "meeting", sourceId: record._id, title: "Meeting cancelled", message: `${record.title} on ${record.date} was cancelled.`, href: "/calendar" });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to cancel meeting.") }, { status: 500 });
  }
}
