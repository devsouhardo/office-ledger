import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { requireManager, requireOrganizationOwner } from "@/lib/membership-context";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { normalizeEmployeeId, parseOptionalDate, safeErrorMessage, toTitleCase } from "@/lib/format";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyMemberships } from "@/lib/notifications";

type RouteContext = { params: Promise<{ membershipId: string }> };
type MembershipAction = "approve" | "reject" | "deactivate" | "promote" | "demote" | "grant_owner" | "revoke_owner" | "edit";

async function getTarget(membershipId: string) {
  if (!mongoose.Types.ObjectId.isValid(membershipId)) return null;
  return Membership.findById(membershipId);
}

async function ensureLastOwnerIsSafe(targetId: string) {
  const target = await Membership.findById(targetId);
  if (!target?.isSupermanager || target.status !== "active") return true;
  const owners = await Membership.countDocuments({
    organizationId: target.organizationId,
    role: "manager",
    isSupermanager: true,
    status: "active",
    _id: { $ne: target._id },
  });
  return owners > 0;
}

function serializeMembership(target: { _id: unknown; role: string; status: string; isSupermanager?: boolean; employeeId?: string; department?: string; designation?: string; joiningDate?: Date }) {
  return {
    id: target._id?.toString(),
    role: target.role,
    status: target.status,
    isSupermanager: Boolean(target.isSupermanager),
    employeeId: target.employeeId ?? "",
    department: target.department ?? "",
    designation: target.designation ?? "",
    joiningDate: target.joiningDate ?? null,
  };
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { membershipId } = await context.params;
    const body = await req.json();
    const action = (body.action ?? "edit") as MembershipAction;
    const requiresOwner = ["deactivate", "promote", "demote", "grant_owner", "revoke_owner"].includes(action);
    const auth = requiresOwner ? await requireOrganizationOwner() : await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const target = await getTarget(membershipId);
    if (!target) return NextResponse.json({ error: "Membership not found." }, { status: 404 });
    const before = target.toObject();
    const reviewerMembershipId = new mongoose.Types.ObjectId(auth.context.membershipId!);
    if (target.organizationId.toString() !== auth.context.organizationId || target.locationId.toString() !== auth.context.locationId) {
      return NextResponse.json({ error: "This member does not belong to your workspace." }, { status: 403 });
    }

    if (action === "approve") {
      if (target.status !== "pending") return NextResponse.json({ error: "This request has already been handled." }, { status: 409 });
      target.status = "active";
      target.approvedByMembershipId = reviewerMembershipId;
      target.approvedAt = new Date();
      target.joiningDate = target.joiningDate ?? new Date();
      await target.save();
      await User.findByIdAndUpdate(target.userId, { $set: { activeMembershipId: target._id } });
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Join request approved", message: "Your organization membership is now active.", href: "/employee-dashboard" });
    }

    if (action === "reject") {
      if (target.status !== "pending") return NextResponse.json({ error: "This request has already been handled." }, { status: 409 });
      target.status = "rejected";
      target.rejectedByMembershipId = reviewerMembershipId;
      target.rejectedAt = new Date();
      await target.save();
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Join request rejected", message: "Your join request was not approved.", href: "/setup-office" });
    }

    if (action === "deactivate") {
      if (target.status !== "active") return NextResponse.json({ error: "Only active members can be deactivated." }, { status: 400 });
      if (!(await ensureLastOwnerIsSafe(target._id.toString()))) return NextResponse.json({ error: "At least one organization owner must remain active." }, { status: 400 });
      target.status = "deactivated";
      target.deactivatedAt = new Date();
      target.deactivatedByMembershipId = reviewerMembershipId;
      target.deactivationReason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : "Member deactivated";
      await target.save();
      await User.updateOne({ _id: target.userId, activeMembershipId: target._id }, { $unset: { activeMembershipId: "" } });
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Membership deactivated", message: "Your organization access was deactivated.", href: "/setup-office" });
    }

    if (action === "promote") {
      if (target.status !== "active" || target.role !== "employee") return NextResponse.json({ error: "Only active employees can be promoted." }, { status: 400 });
      target.role = "manager";
      target.isSupermanager = false;
      await target.save();
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Role updated", message: "You have been promoted to Manager.", href: "/manager-dashboard" });
    }

    if (action === "grant_owner") {
      if (target.status !== "active" || target.role !== "manager") return NextResponse.json({ error: "Owner access can only be granted to an active manager." }, { status: 400 });
      target.isSupermanager = true;
      await target.save();
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Owner access granted", message: "You now have organization owner access.", href: "/settings" });
    }

    if (action === "revoke_owner") {
      if (target.status !== "active" || target.role !== "manager" || !target.isSupermanager) return NextResponse.json({ error: "This member does not currently have owner access." }, { status: 400 });
      if (!(await ensureLastOwnerIsSafe(target._id.toString()))) return NextResponse.json({ error: "At least one organization owner must remain active." }, { status: 400 });
      target.isSupermanager = false;
      await target.save();
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Owner access revoked", message: "Your organization owner access was removed.", href: "/manager-dashboard" });
    }

    if (action === "demote") {
      if (target.status !== "active" || target.role !== "manager") return NextResponse.json({ error: "Only active managers can be demoted." }, { status: 400 });
      if (!(await ensureLastOwnerIsSafe(target._id.toString()))) return NextResponse.json({ error: "At least one organization owner must remain active." }, { status: 400 });
      target.role = "employee";
      target.isSupermanager = false;
      await target.save();
      await notifyMemberships({ organizationId: target.organizationId, locationId: target.locationId, recipientMembershipIds: [target._id], sourceType: "membership", sourceId: target._id, title: "Role updated", message: "Your role was changed to Employee.", href: "/employee-dashboard" });
    }

    if (action === "edit") {
      const employeeId = normalizeEmployeeId(body.employeeId);
      if (employeeId) target.employeeId = employeeId;
      if (typeof body.department === "string") target.department = toTitleCase(body.department);
      if (typeof body.designation === "string") target.designation = toTitleCase(body.designation);
      const joiningDate = parseOptionalDate(body.joiningDate);
      if (joiningDate) target.joiningDate = joiningDate;
      await target.save();
    }

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: `membership.${action}`,
      targetType: "Membership",
      targetId: target._id,
      before,
      after: target.toObject(),
    });

    return NextResponse.json({ membership: serializeMembership(target) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update membership.") }, { status: 500 });
  }
}
