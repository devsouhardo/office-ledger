import mongoose, { Document, Schema } from "mongoose";

export interface INoticeDocument extends Document {
  _id: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  title: string;
  content: string;
  type: "general" | "event" | "holiday" | "urgent";
  authorName: string;
  expiresAt?: Date;
  isPinned: boolean;
  audienceType: "all" | "employees" | "managers" | "department";
  department?: string;
  archivedAt?: Date;
  archivedByMembershipId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const NoticeSchema = new Schema<INoticeDocument>(
  {
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["general", "event", "holiday", "urgent"],
      required: true,
      default: "general",
    },
    authorName: { type: String, required: true, trim: true },
    expiresAt: { type: Date },
    isPinned: { type: Boolean, default: false, index: true },
    audienceType: { type: String, enum: ["all", "employees", "managers", "department"], default: "all", index: true },
    department: { type: String, trim: true },
    archivedAt: { type: Date },
    archivedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
  },
  { timestamps: true },
);

NoticeSchema.index({ locationId: 1, archivedAt: 1, createdAt: -1 });

export const Notice =
  mongoose.models.Notice || mongoose.model<INoticeDocument>("Notice", NoticeSchema);
