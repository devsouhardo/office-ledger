import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Notice } from "@/models/Notice";

const noticeTypes = new Set(["general", "event", "holiday", "urgent"]);

function serializeNotice(record: {
  _id: unknown;
  title: string;
  content: string;
  type: string;
  authorName: string;
  createdAt: Date;
}) {
  return {
    id: record._id?.toString(),
    title: record.title,
    content: record.content,
    type: record.type,
    authorName: record.authorName,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ noticeId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId || !["manager", "superadmin"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noticeId } = await context.params;
    const { title, content, type } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedContent = typeof content === "string" ? content.trim() : "";
    const normalizedType = String(type ?? "");

    if (!normalizedTitle || !normalizedContent) {
      return NextResponse.json({ error: "Title and content are required." }, { status: 400 });
    }

    if (!noticeTypes.has(normalizedType)) {
      return NextResponse.json({ error: "Invalid notice type." }, { status: 400 });
    }

    await connectDB();

    const record = await Notice.findOneAndUpdate(
      { _id: noticeId, locationId: session.user.locationId },
      {
        title: normalizedTitle,
        content: normalizedContent,
        type: normalizedType,
      },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Notice not found" }, { status: 404 });
    }

    return NextResponse.json({ notice: serializeNotice(record) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update notice";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ noticeId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId || !["manager", "superadmin"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { noticeId } = await context.params;

    await connectDB();

    const record = await Notice.findOneAndUpdate(
      { _id: noticeId, locationId: session.user.locationId },
      { archivedAt: new Date(), archivedByMembershipId: session.user.activeMembershipId ?? undefined },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Notice not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to archive announcement";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
