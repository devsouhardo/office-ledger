import mongoose from "mongoose";
import { Membership } from "@/models/Membership";
import { Notification } from "@/models/Notification";

type IdLike = string | mongoose.Types.ObjectId | null | undefined;

function objectId(value: IdLike) {
  const raw = value?.toString();
  return raw && mongoose.Types.ObjectId.isValid(raw) ? new mongoose.Types.ObjectId(raw) : undefined;
}

export async function notifyMemberships(input: {
  organizationId: IdLike;
  locationId: IdLike;
  recipientMembershipIds: IdLike[];
  sourceType: string;
  sourceId?: IdLike;
  title: string;
  message: string;
  href?: string;
}) {
  const organizationId = objectId(input.organizationId);
  const locationId = objectId(input.locationId);
  const recipients = input.recipientMembershipIds.map(objectId).filter(Boolean) as mongoose.Types.ObjectId[];
  if (!organizationId || !locationId || recipients.length === 0) return [];

  const sourceId = objectId(input.sourceId);
  const uniqueRecipients = Array.from(new Set(recipients.map((id) => id.toString()))).map((id) => new mongoose.Types.ObjectId(id));
  return Notification.insertMany(
    uniqueRecipients.map((recipientMembershipId) => ({
      organizationId,
      locationId,
      recipientMembershipId,
      sourceType: input.sourceType,
      sourceId,
      title: input.title,
      message: input.message,
      href: input.href,
      status: "unread",
    })),
    { ordered: false },
  ).catch(() => []);
}

export async function notifyActiveWorkspaceMembers(input: {
  organizationId: IdLike;
  locationId: IdLike;
  excludeMembershipIds?: IdLike[];
  sourceType: string;
  sourceId?: IdLike;
  title: string;
  message: string;
  href?: string;
}) {
  const organizationId = objectId(input.organizationId);
  const locationId = objectId(input.locationId);
  if (!organizationId || !locationId) return [];

  const excluded = new Set((input.excludeMembershipIds ?? []).map((id) => id?.toString()).filter(Boolean));
  const members = await Membership.find({ organizationId, locationId, status: "active" }).select("_id").lean();
  const recipientMembershipIds = members.map((member) => member._id).filter((id) => !excluded.has(id.toString()));
  return notifyMemberships({ ...input, organizationId, locationId, recipientMembershipIds });
}

export async function notifyManagers(input: {
  organizationId: IdLike;
  locationId: IdLike;
  excludeMembershipIds?: IdLike[];
  sourceType: string;
  sourceId?: IdLike;
  title: string;
  message: string;
  href?: string;
  ownersOnly?: boolean;
}) {
  const organizationId = objectId(input.organizationId);
  const locationId = objectId(input.locationId);
  if (!organizationId || !locationId) return [];
  const excluded = new Set((input.excludeMembershipIds ?? []).map((id) => id?.toString()).filter(Boolean));
  const query: Record<string, unknown> = { organizationId, locationId, status: "active", role: "manager" };
  if (input.ownersOnly) query.isSupermanager = true;
  const members = await Membership.find(query).select("_id").lean();
  const recipientMembershipIds = members.map((member) => member._id).filter((id) => !excluded.has(id.toString()));
  return notifyMemberships({ ...input, organizationId, locationId, recipientMembershipIds });
}
