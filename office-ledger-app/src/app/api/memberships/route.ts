import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const memberships = await Membership.find({ userId: session.user.id })
      .populate("organizationId", "name billingEmail")
      .populate("locationId", "name address inviteCode")
      .sort({ updatedAt: -1 })
      .lean();

    return NextResponse.json({
      memberships: memberships.map((membership) => ({
        id: membership._id.toString(),
        role: membership.role,
        status: membership.status,
        employeeId: membership.employeeId ?? "",
        department: membership.department ?? "",
        designation: membership.designation ?? "",
        organization: membership.organizationId,
        location: membership.locationId,
      })),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load memberships";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
