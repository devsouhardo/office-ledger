import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireManager } from "@/lib/membership-context";
import { Notice } from "@/models/Notice";
import { writeAuditLog } from "@/lib/audit-log";
import { safeErrorMessage } from "@/lib/format";

const noticeTypes = new Set(["general", "event", "holiday", "urgent"]);

type NoticeLike = {
  _id: unknown;
  title: string;
  content: string;
  type: string;
  authorName: string;
  createdAt: Date;
  archivedAt?: Date | string | null;
  archivedByMembershipId?: { toString(): string } | null;
};

function serializeNotice(record: NoticeLike) {
  return {
    id: record._id?.toString(),
    title: record.title,
    content: record.content,
    type: record.type,
    authorName: record.authorName,
    createdAt: record.createdAt.toISOString(),
    archivedAt: record.archivedAt ? new Date(record.archivedAt).toISOString() : null,
    archivedByMembershipId: record.archivedByMembershipId?.toString?.() ?? null,
  };
}

type RouteContext = { params: Promise<{ noticeId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { noticeId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(noticeId)) {
      return NextResponse.json({ error: "Announcement id is invalid." }, { status: 400 });
    }

    const { title, content, type } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedContent = typeof content === "string" ? content.trim() : "";
    const normalizedType = String(type ?? "");

    if (!normalizedTitle || !normalizedContent) {
      return NextResponse.json({ error: "Announcement title and content are required." }, { status: 400 });
    }

    if (!noticeTypes.has(normalizedType)) {
      return NextResponse.json({ error: "Announcement category is invalid." }, { status: 400 });
    }

    const before = await Notice.findOne({ _id: noticeId, locationId: auth.context.locationId, archivedAt: { $exists: false } }).lean();
    const record = await Notice.findOneAndUpdate(
      { _id: noticeId, locationId: auth.context.locationId, archivedAt: { $exists: false } },
      {
        title: normalizedTitle,
        content: normalizedContent,
        type: normalizedType,
      },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Announcement not found or already archived." }, { status: 404 });
    }

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "announcement.updated",
      targetType: "Notice",
      targetId: record._id,
      before,
      after: serializeNotice(record),
    });

    return NextResponse.json({ notice: serializeNotice(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update announcement.") }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { noticeId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(noticeId)) {
      return NextResponse.json({ error: "Announcement id is invalid." }, { status: 400 });
    }

    const before = await Notice.findOne({ _id: noticeId, locationId: auth.context.locationId, archivedAt: { $exists: false } }).lean();
    const record = await Notice.findOneAndUpdate(
      { _id: noticeId, locationId: auth.context.locationId, archivedAt: { $exists: false } },
      { archivedAt: new Date(), archivedByMembershipId: auth.context.membershipId },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Announcement not found or already archived." }, { status: 404 });
    }

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "announcement.archived",
      targetType: "Notice",
      targetId: record._id,
      before,
      after: serializeNotice(record),
    });

    return NextResponse.json({ success: true, notice: serializeNotice(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to archive announcement.") }, { status: 500 });
  }
}
