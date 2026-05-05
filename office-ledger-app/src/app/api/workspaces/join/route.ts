import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { normalizeEmployeeId, parseOptionalDate, safeErrorMessage, toTitleCase } from "@/lib/format";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Please sign in to request access." }, { status: 401 });

    const { inviteCode, employeeId, department, designation, joiningDate } = await req.json();
    const normalizedCode = String(inviteCode ?? "").trim().toUpperCase();
    const normalizedEmployeeId = normalizeEmployeeId(employeeId);
    const normalizedDepartment = toTitleCase(department);
    const normalizedDesignation = toTitleCase(designation);

    if (normalizedCode.length !== 6) return NextResponse.json({ error: "Invite code must be exactly 6 characters." }, { status: 400 });
    if (!normalizedEmployeeId || !normalizedDepartment || !normalizedDesignation) {
      return NextResponse.json({ error: "Employee ID, department, and designation are required." }, { status: 400 });
    }

    await connectDB();
    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ error: "User account not found." }, { status: 404 });

    const blockingMembership = await Membership.findOne({ userId: user._id, status: { $in: ["active", "pending"] } }).lean();
    if (blockingMembership) {
      return NextResponse.json(
        { error: blockingMembership.status === "pending" ? "You already have a pending join request." : "You already belong to an organization." },
        { status: 409 },
      );
    }

    const location = await Location.findOne({ inviteCode: normalizedCode, isActive: true });
    if (!location) return NextResponse.json({ error: "Invite code not recognized." }, { status: 404 });

    const existingForLocation = await Membership.findOne({ userId: user._id, locationId: location._id });
    if (existingForLocation?.status === "deactivated") {
      return NextResponse.json({ error: "Your previous access to this organization was deactivated. Please contact management." }, { status: 403 });
    }

    const membership = existingForLocation ?? new Membership({ userId: user._id, locationId: location._id });
    membership.organizationId = location.organizationId;
    membership.role = "employee";
    membership.status = "pending";
    membership.isSupermanager = false;
    membership.employeeId = normalizedEmployeeId;
    membership.department = normalizedDepartment;
    membership.designation = normalizedDesignation;
    membership.joiningDate = parseOptionalDate(joiningDate);
    membership.createdBy = user._id;
    membership.rejectedAt = undefined;
    membership.rejectedBy = undefined;
    await membership.save();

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
      },
      message: "Your join request is waiting for manager approval.",
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to request workspace access.") }, { status: 500 });
  }
}
