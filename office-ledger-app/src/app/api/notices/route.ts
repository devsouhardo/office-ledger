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

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ notices: [] }, { status: session ? 200 : 401 });
    }

    await connectDB();

    const records = await Notice.find({ locationId: session.user.locationId })
      .sort({ createdAt: -1 })
      .limit(100);

    return NextResponse.json({ notices: records.map(serializeNotice) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load notices";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId || !["manager", "superadmin"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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

    const record = await Notice.create({
      locationId: session.user.locationId,
      title: normalizedTitle,
      content: normalizedContent,
      type: normalizedType,
      authorName: session.user.name ?? "Manager",
    });

    return NextResponse.json({ notice: serializeNotice(record) }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create notice";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
