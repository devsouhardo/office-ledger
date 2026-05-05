import { NextResponse } from "next/server";
import { getCurrentMembershipContext } from "@/lib/membership-context";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";

function serializePopulated(value: { _id?: { toString?: () => string }; id?: { toString?: () => string }; name?: string; address?: string; inviteCode?: string; billingEmail?: string } | null) {
  if (!value) return null;
  return {
    id: value._id?.toString?.() ?? value.id?.toString?.(),
    name: value.name ?? "",
    address: value.address ?? "",
    inviteCode: value.inviteCode ?? "",
    billingEmail: value.billingEmail ?? "",
  };
}

export async function GET() {
  try {
    const { session, context, user } = await getCurrentMembershipContext({ allowPending: true });
    if (!session) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    if (!user) return NextResponse.json({ error: "User account not found." }, { status: 404 });

    if (!context?.locationId) {
      return NextResponse.json({ user: { id: user._id.toString(), name: user.name, email: user.email, phone: user.phone ?? "" }, membership: null, organization: null, location: null });
    }

    const [membership, organization, location] = await Promise.all([
      context.membershipId ? Membership.findById(context.membershipId).lean() : null,
      context.organizationId ? Organization.findById(context.organizationId).lean() : null,
      Location.findById(context.locationId).lean(),
    ]);

    return NextResponse.json({
      user: { id: user._id.toString(), name: user.name, email: user.email, phone: user.phone ?? "" },
      membership: membership
        ? {
            id: membership._id.toString(),
            role: membership.role,
            status: membership.status,
            isSupermanager: Boolean(membership.isSupermanager),
            employeeId: membership.employeeId ?? "",
            department: membership.department ?? "",
            designation: membership.designation ?? "",
            joiningDate: membership.joiningDate ?? null,
            organizationId: membership.organizationId.toString(),
            locationId: membership.locationId.toString(),
          }
        : null,
      organization: serializePopulated(organization),
      location: serializePopulated(location),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load membership.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
