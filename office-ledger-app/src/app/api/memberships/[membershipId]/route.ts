import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

type RouteContext = { params: Promise<{ membershipId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { membershipId } = await context.params;
    const body = await req.json();
    const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim().toUpperCase() : undefined;
    const department = typeof body.department === "string" ? body.department.trim() : undefined;
    const designation = typeof body.designation === "string" ? body.designation.trim() : undefined;
    const status = typeof body.status === "string" ? body.status.trim() : undefined;

    await connectDB();

    const target = await Membership.findById(membershipId);
    if (!target) {
      return NextResponse.json({ error: "Membership not found" }, { status: 404 });
    }

    const managerMembership = await Membership.findOne({
      userId: session.user.id,
      organizationId: target.organizationId,
      locationId: target.locationId,
      role: "manager",
      status: "active",
    }).select("_id");

    if (session.user.systemRole !== "superadmin" && !managerMembership) {
      return NextResponse.json({ error: "Only a manager from this workspace can update employment details" }, { status: 403 });
    }

    if (employeeId) {
      const duplicate = await Membership.findOne({
        _id: { $ne: target._id },
        organizationId: target.organizationId,
        employeeId,
      }).select("_id");

      if (duplicate) {
        return NextResponse.json({ error: "Employee ID already exists in this company" }, { status: 400 });
      }

      target.employeeId = employeeId;
    }

    if (department !== undefined) target.department = department;
    if (designation !== undefined) target.designation = designation;
    if (status && ["active", "pending", "inactive", "left"].includes(status)) {
      target.status = status;
      target.leftAt = status === "left" ? new Date() : undefined;
    }

    await target.save();

    // Temporary compatibility for old manager reports that still read employee details from User.
    await User.findByIdAndUpdate(target.userId, {
      ...(employeeId ? { employeeId } : {}),
      ...(department !== undefined ? { department } : {}),
      ...(designation !== undefined ? { designation } : {}),
    });

    return NextResponse.json({
      membership: {
        id: target._id.toString(),
        employeeId: target.employeeId ?? "",
        department: target.department ?? "",
        designation: target.designation ?? "",
        status: target.status,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update membership";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
