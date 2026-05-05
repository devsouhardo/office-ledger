import mongoose, { Document, Schema } from "mongoose";

export interface IOfficeHolidayDocument extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  date: string;
  title: string;
  note?: string;
  isActive: boolean;
  createdByMembershipId?: mongoose.Types.ObjectId;
  updatedByMembershipId?: mongoose.Types.ObjectId;
  removedByMembershipId?: mongoose.Types.ObjectId;
  removedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OfficeHolidaySchema = new Schema<IOfficeHolidayDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    date: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, default: "Office Holiday" },
    note: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
    createdByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    updatedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    removedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    removedAt: { type: Date },
  },
  { timestamps: true },
);

OfficeHolidaySchema.index({ locationId: 1, date: 1, isActive: 1 });
OfficeHolidaySchema.index(
  { locationId: 1, date: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);

export const OfficeHoliday =
  mongoose.models.OfficeHoliday || mongoose.model<IOfficeHolidayDocument>("OfficeHoliday", OfficeHolidaySchema);
