import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

export type ResolvedMembershipContext = {
  userId: string | null;
  membershipId: string | null;
  organizationId: string | null;
  locationId: string | null;
  role: "manager" | "employee" | null;
  status: "active" | "pending" | "rejected" | "deactivated" | "legacy" | null;
  isSupermanager: boolean;
  isSuperadmin: boolean;
};

type IdLike = string | mongoose.Types.ObjectId | null | undefined;
type MembershipRecord = {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  role: "manager" | "employee";
  status: "active" | "pending" | "rejected" | "deactivated";
  isSupermanager?: boolean;
};

function asObjectId(value: IdLike) {
  const stringValue = value?.toString();
  return stringValue && mongoose.Types.ObjectId.isValid(stringValue)
    ? new mongoose.Types.ObjectId(stringValue)
    : null;
}

function emptyContext(userId: IdLike = null, isSuperadmin = false): ResolvedMembershipContext {
  return {
    userId: userId?.toString() ?? null,
    membershipId: null,
    organizationId: null,
    locationId: null,
    role: null,
    status: null,
    isSupermanager: false,
    isSuperadmin,
  };
}

function serializeMembership(membership: MembershipRecord, isSuperadmin = false): ResolvedMembershipContext {
  return {
    userId: membership.userId.toString(),
    membershipId: membership._id.toString(),
    organizationId: membership.organizationId.toString(),
    locationId: membership.locationId.toString(),
    role: membership.role,
    status: membership.status,
    isSupermanager: Boolean(membership.isSupermanager),
    isSuperadmin,
  };
}

export async function resolveMembershipContext(params: {
  userId: IdLike;
  activeMembershipId?: IdLike;
  legacyOrganizationId?: IdLike;
  legacyLocationId?: IdLike;
  isSuperadmin?: boolean;
  includePendingFallback?: boolean;
}): Promise<ResolvedMembershipContext> {
  const userId = asObjectId(params.userId);
  const isSuperadmin = Boolean(params.isSuperadmin);
  if (!userId) return emptyContext(null, isSuperadmin);

  const activeMembershipId = asObjectId(params.activeMembershipId);
  if (activeMembershipId) {
    const membership = await Membership.findOne({ _id: activeMembershipId, userId, status: "active" }).lean();
    if (membership) return serializeMembership(membership, isSuperadmin);
  }

  const fallbackMembership = await Membership.findOne({ userId, status: "active" }).sort({ updatedAt: -1 }).lean();
  if (fallbackMembership) {
    await User.findByIdAndUpdate(userId, { activeMembershipId: fallbackMembership._id });
    return serializeMembership(fallbackMembership, isSuperadmin);
  }

  if (params.includePendingFallback) {
    const nonActiveMembership = await Membership.findOne({
      userId,
      status: { $in: ["pending", "rejected", "deactivated"] },
    }).sort({ updatedAt: -1 }).lean();
    if (nonActiveMembership) return serializeMembership(nonActiveMembership, isSuperadmin);
  }

  const legacyOrganizationId = params.legacyOrganizationId?.toString() ?? null;
  const legacyLocationId = params.legacyLocationId?.toString() ?? null;
  return {
    userId: userId.toString(),
    membershipId: null,
    organizationId: legacyOrganizationId,
    locationId: legacyLocationId,
    role: null,
    status: legacyLocationId ? "legacy" : null,
    isSupermanager: false,
    isSuperadmin,
  };
}

export async function getCurrentMembershipContext(options: { allowPending?: boolean } = {}) {
  const { authOptions } = await import("@/lib/auth");
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return { session: null, context: null, user: null };

  await connectDB();
  const user = await User.findById(session.user.id).select(
    "activeMembershipId organizationId locationId role isActive name email phone",
  );
  if (!user) return { session, context: null, user: null };

  const context = await resolveMembershipContext({
    userId: user._id,
    activeMembershipId: user.activeMembershipId ?? session.user.activeMembershipId,
    legacyOrganizationId: user.organizationId ?? session.user.organizationId,
    legacyLocationId: user.locationId ?? session.user.locationId,
    isSuperadmin: user.role === "superadmin" || session.user.systemRole === "superadmin",
    includePendingFallback: options.allowPending,
  });

  return { session, context, user };
}

export async function requireActiveMembership() {
  const { session, context, user } = await getCurrentMembershipContext();
  if (!session) return { ok: false as const, status: 401, error: "Please sign in to continue." };
  if (!context?.membershipId || context.status !== "active") {
    return { ok: false as const, status: 403, error: "You need an active organization membership to access this feature." };
  }
  return { ok: true as const, session, context, user };
}

export async function requireManager() {
  const result = await requireActiveMembership();
  if (!result.ok) return result;
  if (result.context.isSuperadmin || result.context.role === "manager") return result;
  return { ok: false as const, status: 403, error: "Only managers can perform this action." };
}

export async function requireOrganizationOwner() {
  const result = await requireManager();
  if (!result.ok) return result;
  if (result.context.isSuperadmin || result.context.isSupermanager) return result;
  return { ok: false as const, status: 403, error: "Only the organization owner can perform this action." };
}

export async function requireSuperadmin() {
  const { session, context, user } = await getCurrentMembershipContext();
  if (!session) return { ok: false as const, status: 401, error: "Please sign in to continue." };
  if (context?.isSuperadmin || user?.role === "superadmin") return { ok: true as const, session, context, user };
  return { ok: false as const, status: 403, error: "Only a superadmin can perform this action." };
}
