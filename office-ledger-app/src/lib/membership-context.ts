import mongoose from "mongoose";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

export type ResolvedMembershipContext = {
  membershipId: string | null;
  organizationId: string | null;
  locationId: string | null;
  role: "manager" | "employee" | null;
  status: string | null;
};

type IdLike = string | mongoose.Types.ObjectId | null | undefined;
type MembershipRecord = {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  role: "manager" | "employee";
  status: string;
};

function asObjectId(value: IdLike) {
  const stringValue = value?.toString();
  return stringValue && mongoose.Types.ObjectId.isValid(stringValue)
    ? new mongoose.Types.ObjectId(stringValue)
    : null;
}

function serializeMembership(membership: MembershipRecord): ResolvedMembershipContext {
  return {
    membershipId: membership._id.toString(),
    organizationId: membership.organizationId.toString(),
    locationId: membership.locationId.toString(),
    role: membership.role,
    status: membership.status,
  };
}

export async function resolveMembershipContext(params: {
  userId: IdLike;
  activeMembershipId?: IdLike;
  legacyOrganizationId?: IdLike;
  legacyLocationId?: IdLike;
}): Promise<ResolvedMembershipContext> {
  const userId = asObjectId(params.userId);
  if (!userId) {
    return { membershipId: null, organizationId: null, locationId: null, role: null, status: null };
  }

  const activeMembershipId = asObjectId(params.activeMembershipId);
  if (activeMembershipId) {
    const membership = await Membership.findOne({
      _id: activeMembershipId,
      userId,
      status: "active",
    }).lean();

    if (membership) {
      return serializeMembership(membership);
    }
  }

  const fallbackMembership = await Membership.findOne({ userId, status: "active" }).sort({ updatedAt: -1 }).lean();
  if (fallbackMembership) {
    await User.findByIdAndUpdate(userId, { activeMembershipId: fallbackMembership._id });
    return serializeMembership(fallbackMembership);
  }

  // Migration fallback: old users may still only have organizationId/locationId on User.
  const legacyOrganizationId = params.legacyOrganizationId?.toString() ?? null;
  const legacyLocationId = params.legacyLocationId?.toString() ?? null;
  return {
    membershipId: null,
    organizationId: legacyOrganizationId,
    locationId: legacyLocationId,
    role: null,
    status: legacyLocationId ? "legacy" : null,
  };
}
