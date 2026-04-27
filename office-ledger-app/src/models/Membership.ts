import mongoose, { Schema, Document } from "mongoose";

export type MembershipRole = "manager" | "employee";
export type MembershipStatus = "active" | "pending" | "inactive" | "left";

export interface IMembershipDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  role: MembershipRole;
  status: MembershipStatus;
  employeeId?: string;
  department?: string;
  designation?: string;
  joiningDate?: Date;
  employmentType?: string;
  createdBy?: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  leftAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MembershipSchema = new Schema<IMembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    role: { type: String, enum: ["manager", "employee"], required: true },
    status: { type: String, enum: ["active", "pending", "inactive", "left"], default: "active", index: true },
    employeeId: { type: String, trim: true, uppercase: true },
    department: { type: String, trim: true },
    designation: { type: String, trim: true },
    joiningDate: { type: Date },
    employmentType: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    leftAt: { type: Date },
  },
  { timestamps: true },
);

MembershipSchema.index({ userId: 1, locationId: 1 }, { unique: true });
MembershipSchema.index(
  { organizationId: 1, employeeId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      employeeId: { $type: "string", $exists: true, $gt: "" },
    },
  },
);

export const Membership =
  mongoose.models.Membership || mongoose.model<IMembershipDocument>("Membership", MembershipSchema);
