import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { Location } from "@/models/Location";
import { User } from "@/models/User";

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

  throw new Error("Failed to generate a unique invite code");
}

function toNumber(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeWeekendDays(value: unknown) {
  if (!Array.isArray(value)) return [5, 6];
  const normalized = Array.from(
    new Set(value.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)),
  ).sort((a, b) => a - b);
  return normalized.length ? normalized : [5, 6];
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const role = session?.user.effectiveRole ?? session?.user.role;
    if (!session || !["manager", "superadmin"].includes(role ?? "")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
      return NextResponse.json({ error: "Company, workspace, or address is invalid" }, { status: 400 });
    }

    if (!billingEmail.includes("@")) {
      return NextResponse.json({ error: "Billing email is invalid" }, { status: 400 });
    }

    await connectDB();

    const user = await User.findById(session.user.id);
    if (!user) {
      return NextResponse.json({ error: "Manager account not found" }, { status: 404 });
    }

    let organization = user.organizationId
      ? await Organization.findById(user.organizationId)
      : null;

    if (!organization) {
      organization = await Organization.create({
        name: companyName,
        billingEmail,
        ownerUserId: user._id,
      });
    } else {
      organization.name = companyName;
      organization.billingEmail = billingEmail;
      organization.ownerUserId = organization.ownerUserId ?? user._id;
      await organization.save();
    }

    const inviteCode = await createUniqueInviteCode();
    let location = await Location.findOne({ managerId: user._id, organizationId: organization._id });

    const locationPayload = {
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
    };

    if (location) {
      location.set(locationPayload);
      await location.save();
    } else {
      location = await Location.create(locationPayload);
    }

    const membership = await Membership.findOneAndUpdate(
      { userId: user._id, locationId: location._id },
      {
        userId: user._id,
        organizationId: organization._id,
        locationId: location._id,
        role: "manager",
        status: "active",
        createdBy: user._id,
        approvedBy: user._id,
        approvedAt: new Date(),
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );

    user.activeMembershipId = membership._id;
    // Temporary compatibility while older pages still read organizationId/locationId from User/session.
    user.organizationId = organization._id;
    user.locationId = location._id;
    await user.save();

    return NextResponse.json({
      workspace: {
        id: location._id.toString(),
        organizationId: organization._id.toString(),
        membershipId: membership._id.toString(),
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
    const message = error instanceof Error ? error.message : "Failed to create workspace";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
