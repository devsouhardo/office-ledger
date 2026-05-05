import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Location } from "@/models/Location";
import { Organization } from "@/models/Organization";

export async function POST(req: Request) {
  try {
    const { inviteCode } = await req.json();
    const normalizedCode = String(inviteCode ?? "").trim().toUpperCase();
    if (normalizedCode.length !== 6) {
      return NextResponse.json({ error: "Enter a valid invite code." }, { status: 400 });
    }

    await connectDB();
    const location = await Location.findOne({ inviteCode: normalizedCode, isActive: true }).lean();
    if (!location) {
      return NextResponse.json({ error: "Invite code not recognized." }, { status: 404 });
    }
    const organization = await Organization.findById(location.organizationId).select("name").lean();

    return NextResponse.json({
      preview: {
        organizationName: organization?.name ?? "Organization",
        workspaceName: location.name,
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to preview invite code." }, { status: 500 });
  }
}
