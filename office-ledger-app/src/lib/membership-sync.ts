import mongoose from "mongoose";
import { Membership } from "@/models/Membership";

type IdLike = string | mongoose.Types.ObjectId;

function toObjectId(value: IdLike) {
  return value instanceof mongoose.Types.ObjectId ? value : new mongoose.Types.ObjectId(value);
}

function normalizeEmployeeId(value?: string | null) {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim().toUpperCase();
  return trimmed ? trimmed : undefined;
}

export async function upsertManagerMembership(params: {
  userId: IdLike;
  organizationId: IdLike;
  locationId: IdLike;
  employeeId?: string | null;
  actedByUserId?: IdLike;
  session?: mongoose.ClientSession;
}) {
  const userId = toObjectId(params.userId);
  const organizationId = toObjectId(params.organizationId);
  const locationId = toObjectId(params.locationId);
  const actedByUserId = params.actedByUserId ? toObjectId(params.actedByUserId) : userId;

  let membershipQuery = Membership.findOne({ userId, locationId });
  if (params.session) {
    membershipQuery = membershipQuery.session(params.session);
  }

  let membership = await membershipQuery;
  if (!membership) {
    membership = new Membership({
      userId,
      organizationId,
      locationId,
      role: "manager",
      status: "active",
      createdBy: actedByUserId,
      approvedBy: actedByUserId,
      approvedAt: new Date(),
    });
  }

  membership.organizationId = organizationId;
  membership.locationId = locationId;
  membership.role = "manager";
  membership.status = "active";
  membership.leftAt = undefined;
  membership.createdBy = membership.createdBy ?? actedByUserId;
  membership.approvedBy = actedByUserId;
  membership.approvedAt = membership.approvedAt ?? new Date();

  const employeeId = normalizeEmployeeId(params.employeeId);
  if (employeeId) {
    membership.employeeId = employeeId;
  }

  if (params.session) {
    await membership.save({ session: params.session });
  } else {
    await membership.save();
  }

  return membership;
}

export async function deactivateMembershipForLocation(params: {
  userId: IdLike;
  locationId: IdLike;
  status?: "inactive" | "left";
  session?: mongoose.ClientSession;
}) {
  const userId = toObjectId(params.userId);
  const locationId = toObjectId(params.locationId);

  let membershipQuery = Membership.findOne({ userId, locationId });
  if (params.session) {
    membershipQuery = membershipQuery.session(params.session);
  }

  const membership = await membershipQuery;
  if (!membership) {
    return null;
  }

  membership.status = params.status ?? "inactive";
  membership.leftAt = new Date();

  if (params.session) {
    await membership.save({ session: params.session });
  } else {
    await membership.save();
  }

  return membership;
}
