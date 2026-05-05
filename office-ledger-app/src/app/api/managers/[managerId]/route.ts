import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { deactivateMembershipForLocation, upsertManagerMembership } from "@/lib/membership-sync";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { User } from "@/models/User";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Manager update failed";
}

function normalizeOptionalObjectId(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  return mongoose.Types.ObjectId.isValid(trimmed) ? trimmed : null;
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ managerId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "superadmin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { managerId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(managerId)) {
      return NextResponse.json({ error: "Manager id is invalid." }, { status: 400 });
    }

    const { name, email, employeeId, organizationId } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedEmployeeId = typeof employeeId === "string" ? employeeId.trim().toUpperCase() : "";
    const normalizedOrganizationId = normalizeOptionalObjectId(organizationId);

    if (!normalizedName || !normalizedEmail || !normalizedEmployeeId) {
      return NextResponse.json({ error: "Name, email, and employee ID are required." }, { status: 400 });
    }

    if (normalizedOrganizationId === null) {
      return NextResponse.json({ error: "Organization id is invalid." }, { status: 400 });
    }

    if (!normalizedOrganizationId) {
      return NextResponse.json({ error: "Managers must belong to an organization." }, { status: 400 });
    }

    await connectDB();

    const organizationExists = await Organization.exists({ _id: normalizedOrganizationId });
    if (!organizationExists) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }

    const [duplicateEmailUser, duplicateOrganizationUser, duplicateOrganizationMembership] = await Promise.all([
      User.findOne({
        _id: { $ne: managerId },
        email: normalizedEmail,
      }).select("_id"),
      User.findOne({
        _id: { $ne: managerId },
        organizationId: normalizedOrganizationId,
        employeeId: normalizedEmployeeId,
      }).select("_id"),
      Membership.findOne({
        userId: { $ne: new mongoose.Types.ObjectId(managerId) },
        organizationId: normalizedOrganizationId,
        employeeId: normalizedEmployeeId,
      }).select("_id"),
    ]);

    if (duplicateEmailUser || duplicateOrganizationUser || duplicateOrganizationMembership) {
      return NextResponse.json(
        { error: "A user with this email or employee ID already exists in this organization." },
        { status: 409 },
      );
    }

    const manager = await User.findOne({ _id: managerId, role: "manager" });
    if (!manager) {
      return NextResponse.json({ error: "Manager not found." }, { status: 404 });
    }

    const previousLocationId = manager.locationId?.toString() ?? null;

    manager.name = normalizedName;
    manager.email = normalizedEmail;
    manager.employeeId = normalizedEmployeeId;
    manager.organizationId = normalizedOrganizationId;

    if (manager.locationId) {
      const currentLocation = await Location.findById(manager.locationId).select("organizationId");
      if (!currentLocation || currentLocation.organizationId.toString() !== (normalizedOrganizationId ?? "")) {
        manager.locationId = undefined;
        manager.activeMembershipId = undefined;
      }
    }

    await manager.save();

    if (previousLocationId && !manager.locationId) {
      await deactivateMembershipForLocation({
        userId: manager._id,
        locationId: previousLocationId,
        status: "deactivated",
      });
    }

    if (manager.locationId) {
      const membership = await upsertManagerMembership({
        userId: manager._id,
        organizationId: normalizedOrganizationId,
        locationId: manager.locationId,
        employeeId: normalizedEmployeeId,
        actedByUserId: session.user.id,
      });

      if (manager.activeMembershipId?.toString() !== membership._id.toString()) {
        manager.activeMembershipId = membership._id;
        await manager.save();
      }
    }

    return NextResponse.json({
      manager: {
        id: manager._id.toString(),
        name: manager.name,
        email: manager.email,
        employeeId: manager.employeeId,
        organizationId: manager.organizationId?.toString() ?? null,
        locationId: manager.locationId?.toString() ?? null,
      },
    });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return NextResponse.json(
        { error: "A user with this email or employee ID already exists in this organization." },
        { status: 409 },
      );
    }

    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
