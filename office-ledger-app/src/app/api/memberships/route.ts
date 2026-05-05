import { NextResponse } from "next/server";
import { getCurrentMembershipContext, requireManager } from "@/lib/membership-context";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const scope = url.searchParams.get("scope");

    if (scope === "workspace" || status) {
      const auth = await requireManager();
      if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
      const query: Record<string, unknown> = {
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
      };
      if (status && ["active", "pending", "rejected", "deactivated"].includes(status)) query.status = status;
      const memberships = await Membership.find(query).sort({ status: 1, updatedAt: -1 }).lean();
      const users = await User.find({ _id: { $in: memberships.map((membership) => membership.userId) } })
        .select("name email phone")
        .lean();
      const userMap = new Map(users.map((user) => [user._id.toString(), user]));
      return NextResponse.json({
        memberships: memberships.map((membership) => {
          const user = userMap.get(membership.userId.toString());
          return {
            id: membership._id.toString(),
            userId: membership.userId.toString(),
            name: user?.name ?? "Unknown user",
            email: user?.email ?? "",
            phone: user?.phone ?? "",
            role: membership.role,
            status: membership.status,
            isSupermanager: Boolean(membership.isSupermanager),
            employeeId: membership.employeeId ?? "",
            department: membership.department ?? "",
            designation: membership.designation ?? "",
            joiningDate: membership.joiningDate ?? null,
            organizationId: membership.organizationId.toString(),
            locationId: membership.locationId.toString(),
          };
        }),
      });
    }

    const { session } = await getCurrentMembershipContext({ allowPending: true });
    if (!session) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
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
        isSupermanager: Boolean(membership.isSupermanager),
        employeeId: membership.employeeId ?? "",
        department: membership.department ?? "",
        designation: membership.designation ?? "",
        organization: membership.organizationId,
        location: membership.locationId,
      })),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load memberships.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
