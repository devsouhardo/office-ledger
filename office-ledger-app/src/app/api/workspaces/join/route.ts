import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

function parseOptionalDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const effectiveRole = session.user.effectiveRole ?? session.user.role;
    if (session.user.systemRole === "superadmin" || effectiveRole === "manager") {
      return NextResponse.json(
        { error: "Manager accounts must create a workspace instead of joining with an invite code." },
        { status: 403 },
      );
    }

    const { inviteCode, department, designation, joiningDate } = await req.json();
    const normalizedCode = String(inviteCode ?? "").trim().toUpperCase();
    const normalizedDepartment = typeof department === "string" ? department.trim() : "";
    const normalizedDesignation = typeof designation === "string" ? designation.trim() : "";
    const normalizedJoiningDate = typeof joiningDate === "string" ? joiningDate.trim() : "";

    if (normalizedCode.length !== 6) {
      return NextResponse.json({ error: "Invite code must be exactly 6 characters" }, { status: 400 });
    }

    if (!normalizedDepartment || !normalizedDesignation || !normalizedJoiningDate) {
      return NextResponse.json(
        { error: "Department, designation, and joining date are required." },
        { status: 400 },
      );
    }

    await connectDB();

    const location = await Location.findOne({ inviteCode: normalizedCode, isActive: true });
    if (!location) {
      return NextResponse.json({ error: "Invite code not recognized" }, { status: 404 });
    }

    const user = await User.findById(session.user.id);
    if (!user) {
      return NextResponse.json({ error: "User account not found" }, { status: 404 });
    }

    const membership = await Membership.findOneAndUpdate(
      { userId: user._id, locationId: location._id },
      {
        userId: user._id,
        organizationId: location.organizationId,
        locationId: location._id,
        role: "employee",
        status: "active",
        department: normalizedDepartment || undefined,
        designation: normalizedDesignation || undefined,
        joiningDate: parseOptionalDate(normalizedJoiningDate),
        createdBy: user._id,
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    user.activeMembershipId = membership._id;
    // Temporary compatibility while older dashboard/report APIs still read locationId from User/session.
    user.organizationId = location.organizationId;
    user.locationId = location._id;
    user.department = normalizedDepartment || user.department;
    user.designation = normalizedDesignation || user.designation;
    await user.save();

    return NextResponse.json({
      workspace: {
        id: location._id.toString(),
        organizationId: location.organizationId.toString(),
        membershipId: membership._id.toString(),
        role: membership.role,
        status: membership.status,
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        inviteCode: location.inviteCode,
        capacity: location.capacity ?? 0,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to join workspace";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
