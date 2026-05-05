import mongoose, { Document, Schema } from "mongoose";

export type HolidayChangeAction = "create" | "edit" | "remove";
export type HolidayChangeStatus = "pending" | "approved" | "rejected";

export interface IHolidayChangeRequestDocument extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  holidayId?: mongoose.Types.ObjectId;
  action: HolidayChangeAction;
  status: HolidayChangeStatus;
  date: string;
  title: string;
  note?: string;
  requestedByMembershipId: mongoose.Types.ObjectId;
  reviewedByMembershipId?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const HolidayChangeRequestSchema = new Schema<IHolidayChangeRequestDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    holidayId: { type: Schema.Types.ObjectId, ref: "OfficeHoliday", index: true },
    action: { type: String, enum: ["create", "edit", "remove"], required: true, index: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    date: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, default: "Office Holiday" },
    note: { type: String, trim: true },
    requestedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership", required: true, index: true },
    reviewedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true },
  },
  { timestamps: true },
);

HolidayChangeRequestSchema.index({ locationId: 1, status: 1, date: 1 });
HolidayChangeRequestSchema.index({ holidayId: 1, status: 1 });

export const HolidayChangeRequest =
  mongoose.models.HolidayChangeRequest || mongoose.model<IHolidayChangeRequestDocument>("HolidayChangeRequest", HolidayChangeRequestSchema);
