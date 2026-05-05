import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Complaint } from "@/models/Complaint";

const complaintCategories = new Set(["office_issue", "hr_issue", "technical_issue", "management_issue"]);
const complaintStatuses = new Set(["new", "reviewing", "resolved"]);

function serializeComplaint(record: {
  _id: unknown;
  title: string;
  description: string;
  category: string;
  status: string;
  isAnonymous: boolean;
  authorLabel: string;
  createdAt: Date;
}) {
  return {
    id: record._id?.toString(),
    title: record.title,
    description: record.description,
    category: record.category,
    status: record.status,
    isAnonymous: record.isAnonymous,
    authorLabel: record.authorLabel,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ complaints: [] }, { status: session ? 200 : 401 });
    }

    await connectDB();

    const records = await Complaint.find({ locationId: session.user.locationId })
      .sort({ createdAt: -1 })
      .limit(250);

    return NextResponse.json({ complaints: records.map(serializeComplaint) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load complaints";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId) {
      return NextResponse.json({ error: "Join a workspace before submitting an issue." }, { status: 400 });
    }

    const { title, description, category, isAnonymous } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedDescription = typeof description === "string" ? description.trim() : "";
    const normalizedCategory = String(category ?? "");
    const submitAnonymous = Boolean(isAnonymous);

    if (!normalizedTitle || !normalizedDescription) {
      return NextResponse.json({ error: "Subject and details are required." }, { status: 400 });
    }

    if (!complaintCategories.has(normalizedCategory)) {
      return NextResponse.json({ error: "Invalid issue category." }, { status: 400 });
    }

    await connectDB();

    const displayName =
      typeof session.user.name === "string" && session.user.name.trim()
        ? session.user.name.trim()
        : session.user.email?.split("@")[0] ?? "Team member";

    const record = await Complaint.create({
      locationId: session.user.locationId,
      title: normalizedTitle,
      description: normalizedDescription,
      category: normalizedCategory,
      status: "new",
      isAnonymous: submitAnonymous,
      authorLabel: submitAnonymous ? "Anonymous" : displayName,
    });

    return NextResponse.json({ complaint: serializeComplaint(record) }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create complaint";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user.locationId || !["manager", "superadmin"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { complaintId, status } = await req.json();
    const normalizedStatus = String(status ?? "");

    if (!complaintId) {
      return NextResponse.json({ error: "Complaint id is required." }, { status: 400 });
    }

    if (!complaintStatuses.has(normalizedStatus)) {
      return NextResponse.json({ error: "Invalid issue status." }, { status: 400 });
    }

    await connectDB();

    const record = await Complaint.findOneAndUpdate(
      { _id: complaintId, locationId: session.user.locationId },
      { status: normalizedStatus },
      { new: true },
    );

    if (!record) {
      return NextResponse.json({ error: "Issue not found." }, { status: 404 });
    }

    return NextResponse.json({ complaint: serializeComplaint(record) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update complaint";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
