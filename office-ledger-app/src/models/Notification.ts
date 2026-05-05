import mongoose, { Document, Schema } from "mongoose";

export type NotificationStatus = "unread" | "read";

export interface INotificationDocument extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  recipientMembershipId: mongoose.Types.ObjectId;
  sourceType: string;
  sourceId?: mongoose.Types.ObjectId;
  title: string;
  message: string;
  href?: string;
  status: NotificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotificationDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    recipientMembershipId: { type: Schema.Types.ObjectId, ref: "Membership", required: true, index: true },
    sourceType: { type: String, required: true, trim: true, index: true },
    sourceId: { type: Schema.Types.ObjectId, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    href: { type: String, trim: true },
    status: { type: String, enum: ["unread", "read"], default: "unread", index: true },
  },
  { timestamps: true },
);

NotificationSchema.index({ recipientMembershipId: 1, status: 1, createdAt: -1 });
NotificationSchema.index({ sourceType: 1, sourceId: 1, recipientMembershipId: 1 });

export const Notification = mongoose.models.Notification || mongoose.model<INotificationDocument>("Notification", NotificationSchema);
