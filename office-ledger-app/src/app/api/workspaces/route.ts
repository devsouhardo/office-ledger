import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { Location } from "@/models/Location";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";

function createInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

async function createUniqueInviteCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createInviteCode();
    const existing = await Location.findOne({ inviteCode: code }).select("_id").lean();
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique invite code. Please try again.");
}

function toNumber(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeWeekendDays(value: unknown) {
  if (!Array.isArray(value)) return [5, 6];
  const normalized = Array.from(new Set(value.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))).sort((a, b) => a - b);
  return normalized.length ? normalized : [5, 6];
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in to create an organization." }, { status: 401 });
    }

    await connectDB();
    const user = await User.findById(session.user.id);
    if (!user) return NextResponse.json({ error: "User account not found." }, { status: 404 });

    if (user.role !== "superadmin") {
      const blockingMembership = await Membership.findOne({
        userId: user._id,
        status: { $in: ["active", "pending"] },
      }).select("_id status").lean();
      if (blockingMembership) {
        return NextResponse.json(
          { error: blockingMembership.status === "pending" ? "You already have a pending join request." : "You already belong to an organization." },
          { status: 409 },
        );
      }
    }

    const body = await req.json();
    const companyName = String(body.companyName ?? body.name ?? "").trim();
    const workspaceName = String(body.workspaceName ?? body.name ?? companyName).trim();
    const address = String(body.address ?? "").trim();
    const billingEmail = String(body.billingEmail ?? session.user.email ?? "").trim().toLowerCase();
    const timezone = String(body.timezone ?? "Asia/Dhaka").trim();
    const officeStartTime = String(body.officeStartTime ?? "09:00").trim();
    const officeEndTime = String(body.officeEndTime ?? "17:30").trim();
    const weekendDays = normalizeWeekendDays(body.weekendDays);
    const remoteWorkAllowed = Boolean(body.remoteWorkAllowed ?? true);
    const paidLeaveEnabled = Boolean(body.paidLeaveEnabled ?? false);

    if (companyName.length < 3 || workspaceName.length < 3 || address.length < 8) {
      return NextResponse.json({ error: "Company name, workspace name, and address are required." }, { status: 400 });
    }
    if (!billingEmail.includes("@")) {
      return NextResponse.json({ error: "Billing email is invalid." }, { status: 400 });
    }

    const organization = await Organization.create({ name: companyName, billingEmail, ownerUserId: user._id });
    const inviteCode = await createUniqueInviteCode();
    const location = await Location.create({
      organizationId: organization._id,
      name: workspaceName,
      address,
      timezone,
      officeStartTime,
      officeEndTime,
      lateThresholdMinutes: Math.max(0, toNumber(body.lateThresholdMinutes, 15)),
      weekendDays,
      remoteWorkAllowed,
      remoteDaysPerWeek: remoteWorkAllowed ? Math.max(0, toNumber(body.remoteDaysPerWeek, 2)) : 0,
      requireManagerApproval: Boolean(body.requireManagerApproval ?? true),
      paidLeaveEnabled,
      paidSickLeavesPerYear: paidLeaveEnabled ? Math.max(0, toNumber(body.paidSickLeavesPerYear, 0)) : 0,
      paidCasualLeavesPerYear: paidLeaveEnabled ? Math.max(0, toNumber(body.paidCasualLeavesPerYear, 0)) : 0,
      scheduledBreaks: Array.isArray(body.scheduledBreaks) ? body.scheduledBreaks : [],
      capacity: body.capacity ? Math.max(0, toNumber(body.capacity, 0)) : undefined,
      managerId: user._id,
      inviteCode,
    });

    const membership = await Membership.create({
      userId: user._id,
      organizationId: organization._id,
      locationId: location._id,
      role: "manager",
      status: "active",
      isSupermanager: true,
      createdBy: user._id,
      approvedBy: user._id,
      approvedAt: new Date(),
    });

    user.activeMembershipId = membership._id;
    user.organizationId = organization._id;
    user.locationId = location._id;
    user.role = user.role === "superadmin" ? "superadmin" : "manager";
    await user.save();

    return NextResponse.json({
      workspace: {
        id: location._id.toString(),
        organizationId: organization._id.toString(),
        membershipId: membership._id.toString(),
        role: membership.role,
        status: membership.status,
        name: location.name,
        address: location.address ?? "",
        timezone: location.timezone,
        officeStartTime: location.officeStartTime ?? "09:00",
        officeEndTime: location.officeEndTime ?? "17:30",
        inviteCode: location.inviteCode,
        capacity: location.capacity ?? 0,
        lateThresholdMinutes: location.lateThresholdMinutes ?? 15,
        weekendDays: location.weekendDays ?? [5, 6],
        remoteWorkAllowed: location.remoteWorkAllowed ?? true,
        remoteDaysPerWeek: location.remoteDaysPerWeek ?? 2,
        requireManagerApproval: location.requireManagerApproval ?? true,
        paidLeaveEnabled: location.paidLeaveEnabled ?? false,
        paidSickLeavesPerYear: location.paidSickLeavesPerYear ?? 0,
        paidCasualLeavesPerYear: location.paidCasualLeavesPerYear ?? 0,
        scheduledBreaks: location.scheduledBreaks ?? [],
      },
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create organization.") }, { status: 500 });
  }
}
