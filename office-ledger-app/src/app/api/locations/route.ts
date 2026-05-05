import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { upsertManagerMembership } from "@/lib/membership-sync";
import { Location } from "@/models/Location";
import { User } from "@/models/User";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Request failed";
}

function createInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

async function createUniqueInviteCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createInviteCode();
    const existing = await Location.findOne({ inviteCode: code }).select("_id").lean();
    if (!existing) {
      return code;
    }
  }

  throw new Error("Failed to generate a unique invite code");
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();
    let query = {};
    if (session.user.role !== "superadmin") {
      if (!session.user.organizationId) {
        return NextResponse.json({ locations: [] });
      }

      query = { organizationId: session.user.organizationId };
    }

    const locations = await Location.find(query)
      .populate("managerId", "name email organizationId locationId")
      .populate("organizationId", "name")
      .sort({ createdAt: -1 });

    return NextResponse.json({
      locations: locations.map((location) => ({
        id: location._id.toString(),
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        officeStartTime: location.officeStartTime ?? "09:00",
        officeEndTime: location.officeEndTime ?? "17:30",
        capacity: location.capacity ?? 0,
        inviteCode: location.inviteCode,
        isActive: location.isActive,
        organizationId:
          location.organizationId &&
          typeof location.organizationId === "object" &&
          "_id" in location.organizationId
            ? location.organizationId._id.toString()
            : location.organizationId?.toString(),
        organizationName:
          location.organizationId &&
          typeof location.organizationId === "object" &&
          "name" in location.organizationId
            ? String(location.organizationId.name)
            : "Unassigned",
        managerId:
          location.managerId &&
          typeof location.managerId === "object" &&
          "_id" in location.managerId
            ? location.managerId._id.toString()
            : location.managerId?.toString(),
        managerName:
          location.managerId &&
          typeof location.managerId === "object" &&
          "name" in location.managerId
            ? String(location.managerId.name)
            : "Unassigned",
        managerEmail:
          location.managerId &&
          typeof location.managerId === "object" &&
          "email" in location.managerId
            ? String(location.managerId.email)
            : null,
      })),
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !["superadmin", "manager"].includes(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { name, timezone, managerId, address, capacity } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedTimezone = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "UTC";
    const normalizedAddress = typeof address === "string" ? address.trim() : "";
    const normalizedCapacity = typeof capacity === "number" && Number.isFinite(capacity) ? capacity : undefined;

    if (!normalizedName) {
      return NextResponse.json({ error: "Location name is required" }, { status: 400 });
    }

    await connectDB();
    let resolvedManagerId = session.user.id;
    let resolvedOrganizationId = session.user.organizationId;

    if (session.user.role === "superadmin") {
      const requestedManagerId = typeof managerId === "string" ? managerId.trim() : "";
      if (!requestedManagerId) {
        return NextResponse.json({ error: "A manager account is required" }, { status: 400 });
      }

      const managerUser = await User.findById(requestedManagerId).select("_id organizationId role employeeId");
      if (!managerUser || managerUser.role !== "manager") {
        return NextResponse.json({ error: "Manager account not found" }, { status: 404 });
      }

      if (!managerUser.organizationId) {
        return NextResponse.json({ error: "Manager must belong to an organization before creating a location" }, { status: 400 });
      }

      resolvedManagerId = managerUser._id.toString();
      resolvedOrganizationId = managerUser.organizationId.toString();
    } else if (!resolvedOrganizationId) {
      return NextResponse.json({ error: "Manager account is not assigned to an organization" }, { status: 400 });
    }

    const existingLocation = await Location.findOne({ managerId: resolvedManagerId }).select("_id");
    if (existingLocation) {
      return NextResponse.json({ error: "This manager already has an assigned office." }, { status: 409 });
    }

    const inviteCode = await createUniqueInviteCode();

    const location = await Location.create({
      name: normalizedName,
      organizationId: resolvedOrganizationId,
      managerId: resolvedManagerId,
      timezone: normalizedTimezone,
      address: normalizedAddress || undefined,
      capacity: normalizedCapacity,
      officeStartTime: "09:00",
      officeEndTime: "17:30",
      inviteCode,
    });

    const managerUser = await User.findById(resolvedManagerId).select("_id organizationId employeeId");
    const membership = managerUser
      ? await upsertManagerMembership({
          userId: managerUser._id,
          organizationId: managerUser.organizationId ?? location.organizationId,
          locationId: location._id,
          employeeId: managerUser.employeeId,
          actedByUserId: session.user.id,
        })
      : null;

    await User.findByIdAndUpdate(resolvedManagerId, {
      organizationId: resolvedOrganizationId,
      locationId: location._id,
      ...(membership ? { activeMembershipId: membership._id } : {}),
    });

    return NextResponse.json({
      location: {
        id: location._id.toString(),
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        officeStartTime: location.officeStartTime ?? "09:00",
        officeEndTime: location.officeEndTime ?? "17:30",
        capacity: location.capacity ?? 0,
        inviteCode: location.inviteCode,
        isActive: location.isActive,
        organizationId: location.organizationId.toString(),
        managerId: location.managerId.toString(),
      },
    }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
