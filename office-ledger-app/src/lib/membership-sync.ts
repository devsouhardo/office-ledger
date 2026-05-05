import mongoose from "mongoose";
import { Membership } from "@/models/Membership";
import { normalizeEmployeeId } from "@/lib/format";

type IdLike = string | mongoose.Types.ObjectId;

function toObjectId(value: IdLike) {
  return value instanceof mongoose.Types.ObjectId ? value : new mongoose.Types.ObjectId(value);
}

export async function upsertManagerMembership(params: {
  userId: IdLike;
  organizationId: IdLike;
  locationId: IdLike;
  employeeId?: string | null;
  actedByUserId?: IdLike;
  actedByMembershipId?: IdLike;
  isSupermanager?: boolean;
  session?: mongoose.ClientSession;
}) {
  const userId = toObjectId(params.userId);
  const organizationId = toObjectId(params.organizationId);
  const locationId = toObjectId(params.locationId);
  const actedByUserId = params.actedByUserId ? toObjectId(params.actedByUserId) : userId;
  const actedByMembershipId = params.actedByMembershipId ? toObjectId(params.actedByMembershipId) : undefined;

  let membershipQuery = Membership.findOne({ userId, locationId });
  if (params.session) membershipQuery = membershipQuery.session(params.session);

  let membership = await membershipQuery;
  if (!membership) {
    membership = new Membership({ userId, organizationId, locationId });
  }

  membership.organizationId = organizationId;
  membership.locationId = locationId;
  membership.role = "manager";
  membership.status = "active";
  membership.isSupermanager = Boolean(params.isSupermanager ?? membership.isSupermanager);
  membership.leftAt = undefined;
  membership.deactivatedAt = undefined;
  membership.deactivationReason = undefined;
  membership.createdBy = membership.createdBy ?? actedByUserId;
  membership.createdByMembershipId = membership.createdByMembershipId ?? actedByMembershipId;
  membership.approvedBy = actedByUserId;
  membership.approvedByMembershipId = actedByMembershipId;
  membership.approvedAt = membership.approvedAt ?? new Date();

  const employeeId = normalizeEmployeeId(params.employeeId);
  if (employeeId) membership.employeeId = employeeId;

  await membership.save(params.session ? { session: params.session } : undefined);
  return membership;
}

export async function deactivateMembershipForLocation(params: {
  userId: IdLike;
  locationId: IdLike;
  actedByMembershipId?: IdLike;
  reason?: string;
  session?: mongoose.ClientSession;
}) {
  const userId = toObjectId(params.userId);
  const locationId = toObjectId(params.locationId);

  let membershipQuery = Membership.findOne({ userId, locationId });
  if (params.session) membershipQuery = membershipQuery.session(params.session);

  const membership = await membershipQuery;
  if (!membership) return null;

  membership.status = "deactivated";
  membership.deactivatedAt = new Date();
  membership.leftAt = membership.deactivatedAt;
  membership.deactivationReason = params.reason || "Member deactivated";
  membership.deactivatedByMembershipId = params.actedByMembershipId ? toObjectId(params.actedByMembershipId) : undefined;

  await membership.save(params.session ? { session: params.session } : undefined);
  return membership;
}
