import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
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

export async function GET(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ notices: [] }, { status: auth.status });

    const { searchParams } = new URL(req.url);
    const archiveStatus = searchParams.get("status") === "archived" ? "archived" : "active";
    const isManager = auth.context.role === "manager" || auth.context.isSuperadmin;

    if (archiveStatus === "archived" && !isManager) {
      return NextResponse.json({ error: "Only managers can view archived announcements." }, { status: 403 });
    }

    const records = await Notice.find({
      locationId: auth.context.locationId,
      ...(archiveStatus === "archived" ? { archivedAt: { $exists: true } } : { archivedAt: { $exists: false } }),
    })
      .sort(archiveStatus === "archived" ? { archivedAt: -1, createdAt: -1 } : { createdAt: -1 })
      .limit(100);

    return NextResponse.json({ notices: records.map(serializeNotice) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load announcements.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { title, content, type } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedContent = typeof content === "string" ? content.trim() : "";
    const normalizedType = String(type ?? "general");

    if (!normalizedTitle || !normalizedContent) {
      return NextResponse.json({ error: "Announcement title and content are required." }, { status: 400 });
    }

    if (!noticeTypes.has(normalizedType)) {
      return NextResponse.json({ error: "Announcement category is invalid." }, { status: 400 });
    }

    const record = await Notice.create({
      locationId: auth.context.locationId,
      title: normalizedTitle,
      content: normalizedContent,
      type: normalizedType,
      authorName: auth.session.user.name ?? "Manager",
    });

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "announcement.created",
      targetType: "Notice",
      targetId: record._id,
      after: serializeNotice(record),
    });

    return NextResponse.json({ notice: serializeNotice(record) }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create announcement.") }, { status: 500 });
  }
}
