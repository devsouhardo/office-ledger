import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { deactivateMembershipForLocation, upsertManagerMembership } from "@/lib/membership-sync";
import { Location } from "@/models/Location";
import { User } from "@/models/User";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Office update failed";
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ locationId: string }> },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "superadmin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { locationId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(locationId)) {
      return NextResponse.json({ error: "Location id is invalid." }, { status: 400 });
    }

    const { name, address, timezone, capacity, managerId, isActive } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedAddress = typeof address === "string" ? address.trim() : "";
    const normalizedTimezone = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "UTC";
    const normalizedCapacity = typeof capacity === "number" && Number.isFinite(capacity) ? capacity : 0;
    const normalizedManagerId = typeof managerId === "string" ? managerId.trim() : "";

    if (!normalizedName || !normalizedManagerId) {
      return NextResponse.json({ error: "Office name and manager are required." }, { status: 400 });
    }

    if (!mongoose.Types.ObjectId.isValid(normalizedManagerId)) {
      return NextResponse.json({ error: "Manager id is invalid." }, { status: 400 });
    }

    await connectDB();

    const location = await Location.findById(locationId);
    if (!location) {
      return NextResponse.json({ error: "Office not found." }, { status: 404 });
    }

    const managerUser = await User.findById(normalizedManagerId).select("_id organizationId role locationId employeeId");
    if (!managerUser || managerUser.role !== "manager") {
      return NextResponse.json({ error: "Manager account not found." }, { status: 404 });
    }

    if (!managerUser.organizationId) {
      return NextResponse.json({ error: "Manager must belong to an organization before owning an office." }, { status: 400 });
    }

    const conflictingLocation = await Location.findOne({
      _id: { $ne: locationId },
      managerId: normalizedManagerId,
    }).select("_id");

    if (conflictingLocation) {
      return NextResponse.json({ error: "This manager already has another office assigned." }, { status: 409 });
    }

    const previousManagerId = location.managerId.toString();
    location.name = normalizedName;
    location.address = normalizedAddress || undefined;
    location.timezone = normalizedTimezone;
    location.capacity = normalizedCapacity;
    location.managerId = new mongoose.Types.ObjectId(normalizedManagerId);
    location.organizationId = managerUser.organizationId;
    location.isActive = Boolean(isActive);
    await location.save();

    if (previousManagerId !== normalizedManagerId) {
      const previousMembership = await deactivateMembershipForLocation({
        userId: previousManagerId,
        locationId: location._id,
        status: "deactivated",
      });

      await User.findByIdAndUpdate(previousManagerId, {
        $unset: {
          locationId: 1,
          ...(previousMembership ? { activeMembershipId: 1 } : {}),
        },
      });
    }

    const membership = await upsertManagerMembership({
      userId: normalizedManagerId,
      organizationId: managerUser.organizationId,
      locationId: location._id,
      employeeId: managerUser.employeeId,
      actedByUserId: session.user.id,
    });

    await User.findByIdAndUpdate(normalizedManagerId, {
      organizationId: managerUser.organizationId,
      locationId: location._id,
      activeMembershipId: membership._id,
    });

    return NextResponse.json({
      location: {
        id: location._id.toString(),
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        capacity: location.capacity ?? 0,
        inviteCode: location.inviteCode,
        isActive: location.isActive,
        organizationId: location.organizationId.toString(),
        managerId: location.managerId.toString(),
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
