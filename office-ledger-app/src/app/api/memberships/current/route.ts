import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { resolveMembershipContext } from "@/lib/membership-context";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { User } from "@/models/User";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    const user = await User.findById(session.user.id).select("activeMembershipId organizationId locationId role");
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const context = await resolveMembershipContext({
      userId: user._id,
      activeMembershipId: user.activeMembershipId ?? session.user.activeMembershipId,
      legacyOrganizationId: user.organizationId ?? session.user.organizationId,
      legacyLocationId: user.locationId ?? session.user.locationId,
    });

    if (!context.locationId) {
      return NextResponse.json({ membership: null, organization: null, location: null });
    }

    const [membership, organization, location] = await Promise.all([
      context.membershipId ? Membership.findById(context.membershipId).lean() : null,
      context.organizationId ? Organization.findById(context.organizationId).lean() : null,
      Location.findById(context.locationId).lean(),
    ]);

    return NextResponse.json({
      membership: membership
        ? {
            id: membership._id.toString(),
            role: membership.role,
            status: membership.status,
            employeeId: membership.employeeId ?? "",
            department: membership.department ?? "",
            designation: membership.designation ?? "",
            organizationId: membership.organizationId.toString(),
            locationId: membership.locationId.toString(),
          }
        : null,
      organization: organization
        ? {
            id: organization._id.toString(),
            name: organization.name,
            billingEmail: organization.billingEmail,
          }
        : null,
      location: location
        ? {
            id: location._id.toString(),
            name: location.name,
            address: location.address ?? "",
            inviteCode: location.inviteCode,
          }
        : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load membership";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
