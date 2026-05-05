import mongoose, { Document, Schema } from "mongoose";

export interface IEODSummaryDocument extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  date: string;
  snapshot: Record<string, unknown>;
  managerNote?: string;
  finalizedByMembershipId: mongoose.Types.ObjectId;
  finalizedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const EODSummarySchema = new Schema<IEODSummaryDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    date: { type: String, required: true, index: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    managerNote: { type: String, trim: true },
    finalizedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership", required: true },
    finalizedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

EODSummarySchema.index({ organizationId: 1, locationId: 1, date: 1 }, { unique: true });

export const EODSummary =
  mongoose.models.EODSummary || mongoose.model<IEODSummaryDocument>("EODSummary", EODSummarySchema);
