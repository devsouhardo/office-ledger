import mongoose from "mongoose";
import { AuditLog } from "@/models/AuditLog";

type IdLike = string | mongoose.Types.ObjectId | null | undefined;

function objectId(value: IdLike) {
  const raw = value?.toString();
  return raw && mongoose.Types.ObjectId.isValid(raw) ? new mongoose.Types.ObjectId(raw) : undefined;
}

export async function writeAuditLog(input: {
  organizationId: IdLike;
  locationId: IdLike;
  actorMembershipId?: IdLike;
  actorUserId?: IdLike;
  action: string;
  targetType: string;
  targetId?: IdLike;
  before?: unknown;
  after?: unknown;
  note?: string;
}) {
  const organizationId = objectId(input.organizationId);
  const locationId = objectId(input.locationId);
  if (!organizationId || !locationId) return null;

  return AuditLog.create({
    organizationId,
    locationId,
    actorMembershipId: objectId(input.actorMembershipId),
    actorUserId: objectId(input.actorUserId),
    action: input.action,
    targetType: input.targetType,
    targetId: objectId(input.targetId),
    before: input.before,
    after: input.after,
    note: input.note,
  });
}
