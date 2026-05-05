import mongoose, { Document, Schema } from "mongoose";

export interface IComplaintDocument extends Document {
  _id: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  category: "office_issue" | "hr_issue" | "technical_issue" | "management_issue";
  status: "new" | "reviewing" | "resolved";
  isAnonymous: boolean;
  authorLabel: string;
  createdAt: Date;
  updatedAt: Date;
}

const ComplaintSchema = new Schema<IComplaintDocument>(
  {
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ["office_issue", "hr_issue", "technical_issue", "management_issue"],
      required: true,
    },
    status: {
      type: String,
      enum: ["new", "reviewing", "resolved"],
      default: "new",
      required: true,
    },
    isAnonymous: { type: Boolean, default: true, required: true },
    authorLabel: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

ComplaintSchema.index({ locationId: 1, createdAt: -1 });

export const Complaint =
  mongoose.models.Complaint || mongoose.model<IComplaintDocument>("Complaint", ComplaintSchema);
